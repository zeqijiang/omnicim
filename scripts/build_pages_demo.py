from __future__ import annotations

import json
import shutil
from pathlib import Path
import geopandas as gpd

ROOT = Path(__file__).resolve().parents[1]
FRONTEND_DIST = ROOT / "frontend" / "dist"
WEB_DIR = ROOT / "web"
DOCS_DIR = ROOT / "docs"
DEMO_DATA = DOCS_DIR / "demo_data"


def _read_geojson(path: Path) -> dict | None:
    if not path.exists():
        return None
    return json.loads(gpd.read_file(path).to_json())


def build_static_demo() -> None:
    if DOCS_DIR.exists():
        shutil.rmtree(DOCS_DIR)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    DEMO_DATA.mkdir(parents=True, exist_ok=True)

    # Prefer built React production bundle (frontend/dist), fallback to legacy web/
    if FRONTEND_DIST.exists() and (FRONTEND_DIST / "index.html").exists():
        for item in FRONTEND_DIST.iterdir():
            dst = DOCS_DIR / item.name
            if item.is_dir():
                shutil.copytree(item, dst)
            else:
                shutil.copy2(item, dst)
    else:
        for fname in ("index.html", "styles.css", "app.js"):
            shutil.copy2(WEB_DIR / fname, DOCS_DIR / fname)
    # Prevent GitHub Pages Jekyll from ignoring files
    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")

    # Pick representative real runs: Xi'an normal + latest benchmark Harbin bad_geom + Guangzhou compound
    candidates: list[tuple[str, Path]] = []
    xian_run = ROOT / "runs" / "run_20261218_161814"
    if (xian_run / "pipeline_result.json").exists():
        candidates.append(("xian_cold_demo", xian_run))

    bench_dirs = sorted((ROOT / "eval" / "results").glob("bench_quick_*"), reverse=True)
    if bench_dirs:
        latest_b = bench_dirs[0]
        for label, sub in [
            ("harbin_bad_geom_selfheal", "CIM-10-HAR-bad_geom"),
            ("guangzhou_compound_selfheal", "CIM-24-GUA-compound"),
        ]:
            p = latest_b / sub
            if (p / "pipeline_result.json").exists():
                candidates.append((label, p))

    runs_index = []
    runs_detail = {}

    for run_key, rdir in candidates:
        data = json.loads((rdir / "pipeline_result.json").read_text(encoding="utf-8"))
        # Sanitize absolute local paths before publishing to public GitHub repo
        data["run_id"] = run_key
        data["output_dir"] = f"runs/{run_key}"
        data["bim"]["ifc_path"] = Path(data["bim"]["ifc_path"]).name
        if data["site"].get("exported_geojson_path"):
            data["site"]["exported_geojson_path"] = Path(data["site"]["exported_geojson_path"]).name
        for tr in data.get("traces", []):
            tr["artifacts"] = {k: Path(v).name for k, v in tr.get("artifacts", {}).items() if v}

        plot_src = rdir / "matlab_work" / "pareto_robustness.png"
        if not plot_src.exists():
            # Check retry dirs if infeasible self-heal occurred
            retries = sorted(rdir.glob("matlab_work_retry*/pareto_robustness.png"), reverse=True)
            if retries:
                plot_src = retries[0]
        plot_dst_name = f"pareto_{run_key}.png"
        if plot_src.exists():
            shutil.copy2(plot_src, DEMO_DATA / plot_dst_name)
        data["optimization"]["pareto_plot_path"] = f"./demo_data/{plot_dst_name}"

        opt = data["optimization"]
        rec_id = opt["recommended_solution_id"]
        rec = next((s for s in opt["pareto_front"] if s["solution_id"] == rec_id), opt["pareto_front"][0])

        runs_index.append(
            {
                "run_id": run_key,
                "building_name": data["bim"]["building_name"],
                "city": data["site"]["city"],
                "baseline_eui": opt["baseline_eui_kwh_m2"],
                "recommended_eui": rec["annual_eui_kwh_m2"],
                "saving_pct": rec["energy_saving_pct"],
                "cost_cny_m2": rec["incremental_cost_cny_m2"],
                "grounded_passed": data["grounded_check"]["passed"],
            }
        )
        runs_detail[run_key] = {
            "result": data,
            "site_geometry_utm": {
                "buildings": _read_geojson(rdir / "gis_work" / "buildings_utm.geojson"),
                "parcel": _read_geojson(rdir / "gis_work" / "parcel_utm.geojson"),
            },
            "plot_rel_path": f"./demo_data/{plot_dst_name}",
        }

    bench_summary = None
    bench_file = ROOT / "eval" / "results" / "latest_summary.json"
    if bench_file.exists():
        bench_summary = json.loads(bench_file.read_text(encoding="utf-8"))

    bundle = {
        "runs_index": runs_index,
        "runs_detail": runs_detail,
        "benchmark": bench_summary,
    }
    (DEMO_DATA / "demo_bundle.json").write_text(
        json.dumps(bundle, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Built GitHub Pages static bundle in {DOCS_DIR} with {len(runs_index)} real runs.")


if __name__ == "__main__":
    build_static_demo()
