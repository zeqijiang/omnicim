from __future__ import annotations

from cimopt.schemas.contracts import (
    GroundedCheckResult,
    MatlabOptResult,
    SiteContextResult,
)


def verify_report_grounding(
    report_markdown: str,
    site: SiteContextResult,
    opt: MatlabOptResult,
) -> GroundedCheckResult:
    """Hard numerical groundedness gate: every key metric in the report must match engine JSON."""
    rec = next(
        (s for s in opt.pareto_front if s.solution_id == opt.recommended_solution_id),
        opt.pareto_front[0],
    )
    expected: dict[str, str] = {
        "baseline_eui_kwh_m2": f"{opt.baseline_eui_kwh_m2:.2f}",
        "recommended_eui_kwh_m2": f"{rec.annual_eui_kwh_m2:.2f}",
        "energy_saving_pct": f"{rec.energy_saving_pct:.2f}",
        "incremental_cost_cny_m2": f"{rec.incremental_cost_cny_m2:.2f}",
        "mc_p90_eui_kwh_m2": f"{opt.robustness.p90_eui_kwh_m2:.2f}",
        "south_obstruction_deg": f"{site.facade_obstructions['south'].max_obstruction_angle_deg:.2f}",
        "west_obstruction_deg": f"{site.facade_obstructions['west'].max_obstruction_angle_deg:.2f}",
    }

    mismatches: list[str] = []
    for metric_name, val_str in expected.items():
        if val_str not in report_markdown:
            mismatches.append(f"Missing exact grounded value for {metric_name}: expected '{val_str}'")

    return GroundedCheckResult(
        passed=(len(mismatches) == 0),
        checked_metrics=expected,
        mismatches=mismatches,
    )
