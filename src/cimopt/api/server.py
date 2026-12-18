from __future__ import annotations

import asyncio
import json
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Literal

import geopandas as gpd
import uvicorn
from fastapi import FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from cimopt.agent.state_machine import CIMOptStateMachine
from cimopt.api.auth import AuthStore
from cimopt.config import AppConfig
from cimopt.data_gen.sample_generator import generate_all_samples
from cimopt.engines.opt_matlab import build_revit_patch_bundle
from cimopt.schemas.contracts import BimExtractResult, MatlabOptResult, PipelineRunResult

cfg = AppConfig()
app = FastAPI(title="OmniCIM API", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:8000",
        "http://localhost:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory background job status + SSE event history
JOBS: dict[str, dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()
UPLOADS_DIR = cfg.project_root / "uploads"
AUTH_STORE = AuthStore(cfg.default_runs_dir / "omnicim_auth.db")


class RegisterRequest(BaseModel):
    email: str
    password: str
    name: str = ""


class LoginRequest(BaseModel):
    email: str
    password: str


def _extract_bearer(authorization: str | None) -> str:
    if not authorization:
        return ""
    if authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return authorization.strip()


@app.post("/api/auth/register")
def auth_register(req: RegisterRequest) -> dict[str, Any]:
    try:
        return AUTH_STORE.register(req.email, req.password, req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/auth/login")
def auth_login(req: LoginRequest) -> dict[str, Any]:
    try:
        return AUTH_STORE.login(req.email, req.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@app.post("/api/auth/demo")
def auth_demo() -> dict[str, Any]:
    return AUTH_STORE.login_demo()


@app.get("/api/auth/me")
def auth_me(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    token = _extract_bearer(authorization)
    user = AUTH_STORE.get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {"user": user}


@app.post("/api/auth/logout")
def auth_logout(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    AUTH_STORE.logout(_extract_bearer(authorization))
    return {"ok": True}


class RunRequest(BaseModel):
    prompt: str = Field(
        default="针对西安校园教学楼，在增量改造成本不超过260元/m2的前提下，结合周边建筑遮挡优化各朝向窗墙比、保温与外遮阳，目标综合节能15%以上。"
    )
    fault_test: bool = False
    provider: Literal["auto", "openai", "gemini", "mock"] = "mock"
    upload_id: str | None = None


def _load_pipeline_result(run_id: str) -> tuple[Path, dict[str, Any]]:
    run_dir = (cfg.default_runs_dir / run_id).resolve()
    if not str(run_dir).startswith(str(cfg.default_runs_dir.resolve())):
        raise HTTPException(status_code=400, detail="Invalid run_id")
    res_file = run_dir / "pipeline_result.json"
    if not res_file.exists():
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found")
    return run_dir, json.loads(res_file.read_text(encoding="utf-8"))


def _read_geojson_safe(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        gdf = gpd.read_file(path)
        return json.loads(gdf.to_json())
    except Exception:
        return None


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "OmniCIM",
        "version": "0.3.0",
        "features": ["sse_progress", "ifc_geojson_upload", "dynamic_revit_patch", "dual_root_cause_self_heal"],
        "qgis_available": cfg.qgis_process_bat.exists(),
        "matlab_available": cfg.matlab_exe.exists(),
    }


@app.post("/api/upload")
async def upload_models(
    ifc_file: UploadFile | None = File(default=None),
    site_file: UploadFile | None = File(default=None),
    parcel_file: UploadFile | None = File(default=None),
) -> dict[str, Any]:
    """Upload user Revit-exported IFC and/or custom GeoJSON site files."""
    if not any([ifc_file, site_file, parcel_file]):
        raise HTTPException(status_code=400, detail="Please upload at least one .ifc or .geojson file.")

    upload_id = f"up_{uuid.uuid4().hex[:10]}"
    target_dir = UPLOADS_DIR / upload_id
    target_dir.mkdir(parents=True, exist_ok=True)
    saved: dict[str, str] = {}

    async def _save(uf: UploadFile | None, allowed_ext: tuple[str, ...], key: str, fixed_name: str) -> None:
        if uf is None or not uf.filename:
            return
        ext = Path(uf.filename).suffix.lower()
        if ext not in allowed_ext:
            raise HTTPException(status_code=400, detail=f"Invalid extension '{ext}' for {key}; expected {allowed_ext}")
        content = await uf.read()
        if len(content) > 50 * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"File {uf.filename} exceeds 50MB limit")
        dst = target_dir / fixed_name
        dst.write_bytes(content)
        saved[key] = uf.filename

    await _save(ifc_file, (".ifc",), "ifc", "model.ifc")
    await _save(site_file, (".geojson", ".json"), "site", "site_buildings.geojson")
    await _save(parcel_file, (".geojson", ".json"), "parcel", "site_parcel.geojson")

    return {"upload_id": upload_id, "files": saved}


@app.get("/api/runs")
def list_runs() -> dict[str, Any]:
    runs_dir = cfg.default_runs_dir
    items: list[dict[str, Any]] = []
    if runs_dir.exists():
        for d in sorted(runs_dir.iterdir(), reverse=True):
            res_file = d / "pipeline_result.json"
            if d.is_dir() and res_file.exists():
                try:
                    data = json.loads(res_file.read_text(encoding="utf-8"))
                    opt = data["optimization"]
                    rec_id = opt["recommended_solution_id"]
                    rec = next(
                        (s for s in opt["pareto_front"] if s["solution_id"] == rec_id),
                        opt["pareto_front"][0],
                    )
                    items.append(
                        {
                            "run_id": data["run_id"],
                            "building_name": data["bim"]["building_name"],
                            "city": data["site"]["city"],
                            "baseline_eui": opt["baseline_eui_kwh_m2"],
                            "recommended_eui": rec["annual_eui_kwh_m2"],
                            "saving_pct": rec["energy_saving_pct"],
                            "cost_cny_m2": rec["incremental_cost_cny_m2"],
                            "grounded_passed": data["grounded_check"]["passed"],
                            "repair_count": (
                                len(data["bim"].get("repairs_applied", []))
                                + len(data["site"].get("repairs_applied", []))
                                + len(opt.get("relaxed_constraints", []))
                            ),
                        }
                    )
                except Exception:
                    continue
    return {"runs": items}


@app.get("/api/runs/{run_id}")
def get_run(run_id: str) -> dict[str, Any]:
    run_dir, data = _load_pipeline_result(run_id)
    gis_work = run_dir / "gis_work"
    buildings_utm = _read_geojson_safe(gis_work / "buildings_utm.geojson")
    parcel_utm = _read_geojson_safe(gis_work / "parcel_utm.geojson")
    return {
        "result": data,
        "site_geometry_utm": {
            "buildings": buildings_utm,
            "parcel": parcel_utm,
        },
        "has_pareto_plot": (run_dir / "matlab_work" / "pareto_robustness.png").exists()
        or bool(data.get("optimization", {}).get("pareto_plot_path") and Path(data["optimization"]["pareto_plot_path"]).exists()),
    }


@app.get("/api/runs/{run_id}/pareto-plot")
def get_pareto_plot(run_id: str) -> FileResponse:
    run_dir, data = _load_pipeline_result(run_id)
    plot_path = Path(data.get("optimization", {}).get("pareto_plot_path") or "")
    if not plot_path.exists():
        plot_path = run_dir / "matlab_work" / "pareto_robustness.png"
    if not plot_path.exists():
        raise HTTPException(status_code=404, detail="Pareto plot not found")
    return FileResponse(plot_path, media_type="image/png")


@app.get("/api/runs/{run_id}/revit-patch")
def get_revit_patch(
    run_id: str,
    solution_id: int | None = Query(default=None, description="Pareto solution ID to export"),
    download: bool = Query(default=False),
) -> JSONResponse:
    _, data = _load_pipeline_result(run_id)
    bim = BimExtractResult.model_validate(data["bim"])
    opt = MatlabOptResult.model_validate(data["optimization"])
    bundle = build_revit_patch_bundle(bim=bim, opt=opt, solution_id=solution_id)
    headers = {}
    if download:
        fname = f"omnicim_revit_patch_{run_id}_sol{bundle.recommended_solution_id}.json"
        headers["Content-Disposition"] = f'attachment; filename="{fname}"'
    return JSONResponse(content=bundle.model_dump(mode="json"), headers=headers)


def _append_job_event(job_id: str, event: dict[str, Any]) -> None:
    with JOBS_LOCK:
        if job_id in JOBS:
            event["ts"] = round(time.time(), 2)
            JOBS[job_id]["events"].append(event)


def _execute_run_job(job_id: str, req: RunRequest) -> None:
    try:
        samples = generate_all_samples(cfg.default_data_dir)
        ifc_path = samples["ifc_missing_pset"] if req.fault_test else samples["ifc_normal"]
        site_path = samples["site_buildings_invalid"] if req.fault_test else samples["site_buildings"]
        parcel_path = samples["site_parcel"]

        if req.upload_id:
            up_dir = (UPLOADS_DIR / req.upload_id).resolve()
            if str(up_dir).startswith(str(UPLOADS_DIR.resolve())) and up_dir.exists():
                if (up_dir / "model.ifc").exists():
                    ifc_path = up_dir / "model.ifc"
                if (up_dir / "site_buildings.geojson").exists():
                    site_path = up_dir / "site_buildings.geojson"
                if (up_dir / "site_parcel.geojson").exists():
                    parcel_path = up_dir / "site_parcel.geojson"

        sm = CIMOptStateMachine(config=cfg, llm_provider=req.provider)
        res: PipelineRunResult = sm.run(
            user_prompt=req.prompt,
            ifc_path=ifc_path,
            site_buildings_geojson=site_path,
            site_parcel_geojson=parcel_path,
            on_event=lambda ev: _append_job_event(job_id, ev),
        )
        with JOBS_LOCK:
            JOBS[job_id]["status"] = "completed"
            JOBS[job_id]["run_id"] = res.run_id
            JOBS[job_id]["events"].append(
                {"type": "job_completed", "status": "completed", "run_id": res.run_id, "message": "全链路闭环执行完成"}
            )
    except Exception as exc:
        with JOBS_LOCK:
            JOBS[job_id]["status"] = "failed"
            JOBS[job_id]["error"] = str(exc)
            JOBS[job_id]["events"].append(
                {"type": "job_failed", "status": "failed", "message": str(exc)}
            )


@app.post("/api/runs")
def trigger_run(req: RunRequest) -> dict[str, Any]:
    job_id = f"job_{uuid.uuid4().hex[:8]}"
    with JOBS_LOCK:
        JOBS[job_id] = {
            "job_id": job_id,
            "status": "running",
            "run_id": None,
            "error": None,
            "events": [
                {"type": "job_started", "step": "INIT", "status": "running", "message": "任务已入队，正在初始化三引擎状态机..."}
            ],
        }
    t = threading.Thread(target=_execute_run_job, args=(job_id, req), daemon=True)
    t.start()
    return {"job_id": job_id, "status": "running"}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> dict[str, Any]:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "job_id": job["job_id"],
        "status": job["status"],
        "run_id": job["run_id"],
        "error": job["error"],
        "event_count": len(job["events"]),
    }


@app.get("/api/jobs/{job_id}/events")
async def stream_job_events(job_id: str) -> StreamingResponse:
    """Server-Sent Events (SSE) stream pushing real-time BIM/GIS/MATLAB stage updates."""
    with JOBS_LOCK:
        if job_id not in JOBS:
            raise HTTPException(status_code=404, detail="Job not found")

    async def event_gen():
        cursor = 0
        while True:
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if not job:
                    break
                new_events = list(job["events"][cursor:])
                status = job["status"]
            for ev in new_events:
                cursor += 1
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
            if status in ("completed", "failed") and cursor >= len(JOBS[job_id]["events"]):
                break
            await asyncio.sleep(0.35)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive"},
    )


@app.get("/api/benchmark")
def get_benchmark_summary() -> dict[str, Any]:
    summary_file = cfg.project_root / "eval" / "results" / "latest_summary.json"
    if not summary_file.exists():
        return {"available": False, "summary": None}
    return {"available": True, "summary": json.loads(summary_file.read_text(encoding="utf-8"))}


# Prefer built React production bundle (frontend/dist), fallback to legacy web/
frontend_dist = cfg.project_root / "frontend" / "dist"
static_dir = frontend_dist if frontend_dist.exists() else (cfg.project_root / "web")
if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="web")


def main() -> None:
    uvicorn.run("cimopt.api.server:app", host="127.0.0.1", port=8000, reload=False)


if __name__ == "__main__":
    main()
