from __future__ import annotations

import json
import threading
import uuid
from pathlib import Path
from typing import Any, Literal

import geopandas as gpd
import uvicorn
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from cimopt.agent.state_machine import CIMOptStateMachine
from cimopt.config import AppConfig
from cimopt.data_gen.sample_generator import generate_all_samples
from cimopt.engines.opt_matlab import build_revit_patch_bundle
from cimopt.schemas.contracts import BimExtractResult, MatlabOptResult, PipelineRunResult

cfg = AppConfig()
app = FastAPI(title="OmniCIM API", version="0.2.0")

# In-memory background job status tracker
JOBS: dict[str, dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()


class RunRequest(BaseModel):
    prompt: str = Field(
        default="针对西安校园教学楼，在增量改造成本不超过260元/m2的前提下，结合周边建筑遮挡优化各朝向窗墙比、保温与外遮阳，目标综合节能15%以上。"
    )
    fault_test: bool = False
    provider: Literal["auto", "openai", "gemini", "mock"] = "mock"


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
        "qgis_available": cfg.qgis_process_bat.exists(),
        "matlab_available": cfg.matlab_exe.exists(),
    }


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


def _execute_run_job(job_id: str, req: RunRequest) -> None:
    try:
        samples = generate_all_samples(cfg.default_data_dir)
        ifc_path = samples["ifc_missing_pset"] if req.fault_test else samples["ifc_normal"]
        site_path = samples["site_buildings_invalid"] if req.fault_test else samples["site_buildings"]
        parcel_path = samples["site_parcel"]

        sm = CIMOptStateMachine(config=cfg, llm_provider=req.provider)
        res: PipelineRunResult = sm.run(
            user_prompt=req.prompt,
            ifc_path=ifc_path,
            site_buildings_geojson=site_path,
            site_parcel_geojson=parcel_path,
        )
        with JOBS_LOCK:
            JOBS[job_id] = {"job_id": job_id, "status": "completed", "run_id": res.run_id, "error": None}
    except Exception as exc:
        with JOBS_LOCK:
            JOBS[job_id] = {"job_id": job_id, "status": "failed", "run_id": None, "error": str(exc)}


@app.post("/api/runs")
def trigger_run(req: RunRequest) -> dict[str, Any]:
    job_id = f"job_{uuid.uuid4().hex[:8]}"
    with JOBS_LOCK:
        JOBS[job_id] = {"job_id": job_id, "status": "running", "run_id": None, "error": None}
    t = threading.Thread(target=_execute_run_job, args=(job_id, req), daemon=True)
    t.start()
    return {"job_id": job_id, "status": "running"}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> dict[str, Any]:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.get("/api/benchmark")
def get_benchmark_summary() -> dict[str, Any]:
    summary_file = cfg.project_root / "eval" / "results" / "latest_summary.json"
    if not summary_file.exists():
        return {"available": False, "summary": None}
    return {"available": True, "summary": json.loads(summary_file.read_text(encoding="utf-8"))}


web_dir = cfg.project_root / "web"
if web_dir.exists():
    app.mount("/", StaticFiles(directory=str(web_dir), html=True), name="web")


def main() -> None:
    uvicorn.run("cimopt.api.server:app", host="127.0.0.1", port=8000, reload=False)


if __name__ == "__main__":
    main()
