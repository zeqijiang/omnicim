from __future__ import annotations

import json
import subprocess
from pathlib import Path

from cimopt.config import AppConfig
from cimopt.schemas.contracts import (
    BimExtractResult,
    MatlabOptResult,
    OptimizationConstraints,
    RevitParamPatchItem,
    RevitPatchBundle,
    SiteContextResult,
)


def _escape_matlab_str(path: Path) -> str:
    return str(path.resolve()).replace("'", "''")


def run_matlab_optimization(
    bim: BimExtractResult,
    site: SiteContextResult,
    constraints: OptimizationConstraints,
    work_dir: Path,
    config: AppConfig,
) -> MatlabOptResult:
    """Invoke local MATLAB R2025b -batch to run gamultiobj Pareto optimization + Monte Carlo robustness."""
    if not config.matlab_exe.exists():
        raise FileNotFoundError(f"MATLAB executable not found at {config.matlab_exe}")

    work_dir.mkdir(parents=True, exist_ok=True)
    input_json = work_dir / "matlab_input.json"
    output_json = work_dir / "matlab_output.json"
    plot_png = work_dir / "pareto_robustness.png"

    payload = {
        "bim": bim.model_dump(mode="json"),
        "site": site.model_dump(mode="json"),
        "constraints": constraints.model_dump(mode="json"),
    }
    input_json.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    scripts_dir = _escape_matlab_str(config.matlab_scripts_dir)
    in_arg = _escape_matlab_str(input_json)
    out_arg = _escape_matlab_str(output_json)
    png_arg = _escape_matlab_str(plot_png)

    batch_expr = f"addpath('{scripts_dir}'); run_pareto_opt('{in_arg}', '{out_arg}', '{png_arg}');"
    proc = subprocess.run(
        [str(config.matlab_exe), "-batch", batch_expr],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=config.matlab_timeout_sec,
    )
    if proc.returncode != 0 or not output_json.exists():
        raise RuntimeError(
            f"MATLAB optimization failed (exit={proc.returncode}).\n"
            f"STDOUT:\n{proc.stdout[-800:]}\nSTDERR:\n{proc.stderr[-800:]}"
        )

    raw = json.loads(output_json.read_text(encoding="utf-8"))
    # Handle MATLAB jsonencode collapsing 1-element arrays to dict
    if isinstance(raw.get("pareto_front"), dict):
        raw["pareto_front"] = [raw["pareto_front"]]
    if not isinstance(raw.get("relaxed_constraints"), list):
        raw["relaxed_constraints"] = []

    return MatlabOptResult.model_validate(raw)


def build_revit_patch_bundle(
    bim: BimExtractResult,
    opt: MatlabOptResult,
    solution_id: int | None = None,
) -> RevitPatchBundle:
    """Map a chosen (or recommended) MATLAB Pareto solution back to Revit ElementIds for highlight & writeback."""
    target_id = solution_id if solution_id is not None else opt.recommended_solution_id
    rec = next(
        (s for s in opt.pareto_front if s.solution_id == target_id),
        opt.pareto_front[0],
    )
    d = rec.design
    target_wwr = {
        "south": d.wwr_south,
        "north": d.wwr_north,
        "east": d.wwr_east,
        "west": d.wwr_west,
    }
    target_oh = {
        "south": d.overhang_south_m,
        "north": 0.0,
        "east": 0.15,
        "west": d.overhang_west_m,
    }

    patches: list[RevitParamPatchItem] = []
    for elem in bim.element_mappings:
        if elem.ifc_class == "IfcWall" and elem.orientation in target_wwr:
            base_u = bim.facades[elem.orientation].u_wall_w_m2k  # type: ignore[index]
            if abs(base_u - d.u_wall_w_m2k) >= 0.02:
                patches.append(
                    RevitParamPatchItem(
                        revit_element_id=elem.revit_element_id,
                        global_id=elem.global_id,
                        ifc_class=elem.ifc_class,
                        element_name=elem.name,
                        orientation=elem.orientation,
                        action="update_parameters",
                        parameter_updates={
                            "ThermalTransmittance": d.u_wall_w_m2k,
                            "Comments": (
                                f"[CIMOpt Sol#{rec.solution_id}] Upgrade wall U: "
                                f"{base_u:.2f} -> {d.u_wall_w_m2k:.2f} W/m2K"
                            ),
                        },
                        reason=f"Reduce envelope thermal loss ({base_u:.2f} -> {d.u_wall_w_m2k:.2f} W/m2K)",
                    )
                )
        elif elem.ifc_class == "IfcWindow" and elem.orientation in target_wwr:
            o = elem.orientation
            base_f = bim.facades[o]  # type: ignore[index]
            new_wwr = target_wwr[o]
            new_oh = target_oh[o]
            patches.append(
                RevitParamPatchItem(
                    revit_element_id=elem.revit_element_id,
                    global_id=elem.global_id,
                    ifc_class=elem.ifc_class,
                    element_name=elem.name,
                    orientation=o,
                    action="update_parameters",
                    parameter_updates={
                        "Target_WWR": new_wwr,
                        "ThermalTransmittance": d.u_window_w_m2k,
                        "SHGC": d.shgc_window,
                        "OverhangDepthM": new_oh,
                        "Comments": (
                            f"[CIMOpt Sol#{rec.solution_id}] WWR {base_f.wwr:.2f}->{new_wwr:.2f}, "
                            f"U={d.u_window_w_m2k:.2f}, SHGC={d.shgc_window:.2f}, OH={new_oh:.2f}m"
                        ),
                    },
                    reason=(
                        f"Optimize {o} glazing & shading for site obstruction and "
                        f"{rec.energy_saving_pct:.1f}% EUI reduction"
                    ),
                )
            )

    return RevitPatchBundle(
        source_ifc=bim.ifc_path,
        recommended_solution_id=rec.solution_id,
        expected_energy_saving_pct=rec.energy_saving_pct,
        incremental_cost_cny_m2=rec.incremental_cost_cny_m2,
        patches=patches,
    )
