from __future__ import annotations

from pathlib import Path
from cimopt.agent.state_machine import CIMOptStateMachine
from cimopt.config import AppConfig
from cimopt.data_gen.sample_generator import generate_all_samples


def test_end_to_end_normal_and_fault_self_healing(tmp_path: Path) -> None:
    cfg = AppConfig()
    samples = generate_all_samples(tmp_path / "samples")
    sm = CIMOptStateMachine(config=cfg, llm_provider="mock")

    # 1. Fault-injected test: missing thermal Pset IFC + self-intersecting WGS84 GeoJSON
    res = sm.run(
        user_prompt="针对西安校园教学楼，预算不超过260元/m2，目标综合节能15%以上，兼顾能耗与成本。",
        ifc_path=samples["ifc_missing_pset"],
        site_buildings_geojson=samples["site_buildings_invalid"],
        site_parcel_geojson=samples["site_parcel"],
        run_dir=tmp_path / "run_fault_heal",
    )

    assert res.bim.repairs_applied, "Expected BIM missing thermal Pset repair"
    assert any("fixgeometries" in r or "invalid" in r for r in res.site.repairs_applied), "Expected GIS invalid geometry repair"
    assert any("reproject" in r.lower() for r in res.site.repairs_applied), "Expected GIS CRS reprojection repair"
    assert res.site.working_crs == "EPSG:32649"
    assert len(res.optimization.pareto_front) >= 2
    assert res.optimization.robustness.mc_samples == 600
    assert len(res.revit_patch.patches) > 0
    assert res.grounded_check.passed, f"Groundedness failed: {res.grounded_check.mismatches}"
    assert Path(res.optimization.pareto_plot_path or "").exists()
