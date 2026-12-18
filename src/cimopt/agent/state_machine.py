from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path

from cimopt.agent.grounded_check import verify_report_grounding
from cimopt.agent.llm_client import Provider, UnifiedLLMClient, build_strict_grounded_report
from cimopt.config import AppConfig
from cimopt.engines.bim_ifc import extract_bim_from_ifc
from cimopt.engines.gis_qgis import analyze_site_with_qgis
from cimopt.engines.opt_matlab import build_revit_patch_bundle, run_matlab_optimization
from cimopt.schemas.contracts import (
    AgentStepTrace,
    OptimizationConstraints,
    PipelineRunResult,
)


class CIMOptStateMachine:
    """Explicit finite-state orchestrator: Parse -> BIM -> GIS -> MATLAB (+Infeasible Self-Heal) -> Grounded Report."""

    def __init__(self, config: AppConfig | None = None, llm_provider: Provider = "auto") -> None:
        self.config = config or AppConfig()
        self.llm = UnifiedLLMClient(provider=llm_provider)

    def run(
        self,
        user_prompt: str,
        ifc_path: Path,
        site_buildings_geojson: Path,
        site_parcel_geojson: Path | None = None,
        run_dir: Path | None = None,
        constraints_override: OptimizationConstraints | None = None,
    ) -> PipelineRunResult:
        run_id = datetime.now().strftime("run_%Y%m%d_%H%M%S")
        out_dir = run_dir or (self.config.default_runs_dir / run_id)
        out_dir.mkdir(parents=True, exist_ok=True)
        traces: list[AgentStepTrace] = []

        # State 1: PARSE_INTENT
        t0 = time.perf_counter()
        constraints = constraints_override or self.llm.parse_constraints(user_prompt)
        traces.append(
            AgentStepTrace(
                step_name="PARSE_INTENT",
                status="ok",
                duration_sec=round(time.perf_counter() - t0, 3),
                summary=(
                    f"Parsed constraints ({self.llm.active_provider()}): city={constraints.city}, "
                    f"budget<={constraints.max_incremental_cost_cny_m2} CNY/m2, "
                    f"saving>={constraints.target_energy_saving_pct}%"
                ),
            )
        )

        # State 2: BIM_EXTRACT (IfcOpenShell + missing thermal Pset self-heal)
        t0 = time.perf_counter()
        bim = extract_bim_from_ifc(ifc_path=ifc_path, climate_zone=constraints.climate_zone)
        bim_json_path = out_dir / "bim_extract.json"
        bim_json_path.write_text(bim.model_dump_json(indent=2), encoding="utf-8")
        traces.append(
            AgentStepTrace(
                step_name="BIM_EXTRACT",
                status="repaired" if bim.repairs_applied else "ok",
                duration_sec=round(time.perf_counter() - t0, 3),
                summary=(
                    f"Extracted {bim.building_name}: GFA={bim.gross_floor_area_m2} m2, "
                    f"{len(bim.element_mappings)} Revit-mapped elements"
                ),
                repairs=bim.repairs_applied,
                artifacts={"bim_extract": str(bim_json_path)},
            )
        )

        # State 3: GIS_SITE_ANALYSIS (QGIS 4.4 CLI + CRS/topology self-heal)
        t0 = time.perf_counter()
        site = analyze_site_with_qgis(
            buildings_geojson=site_buildings_geojson,
            work_dir=out_dir / "gis_work",
            config=self.config,
            parcel_geojson=site_parcel_geojson,
            city=constraints.city,
            climate_zone=constraints.climate_zone,
            min_setback_m=constraints.min_setback_m,
            target_height_override_m=bim.total_height_m,
        )
        site_json_path = out_dir / "site_context.json"
        site_json_path.write_text(site.model_dump_json(indent=2), encoding="utf-8")
        traces.append(
            AgentStepTrace(
                step_name="GIS_SITE_ANALYSIS",
                status="repaired" if site.repairs_applied else "ok",
                duration_sec=round(time.perf_counter() - t0, 3),
                summary=(
                    f"QGIS site analysis in {site.working_crs}: "
                    f"South obs={site.facade_obstructions['south'].max_obstruction_angle_deg} deg, "
                    f"West obs={site.facade_obstructions['west'].max_obstruction_angle_deg} deg"
                ),
                repairs=site.repairs_applied,
                artifacts={"site_context": str(site_json_path)},
            )
        )

        # State 4: MATLAB_OPTIMIZE (+ Dual Root-Cause Infeasible Self-Heal: Budget Bottleneck vs Physics Ceiling)
        t0 = time.perf_counter()
        active_constraints = constraints.model_copy(deep=True)
        opt = run_matlab_optimization(
            bim=bim,
            site=site,
            constraints=active_constraints,
            work_dir=out_dir / "matlab_work",
            config=self.config,
        )
        relaxed_notes: list[str] = []
        attempt = 0
        while not opt.feasible and attempt < self.config.max_repair_retries:
            attempt += 1
            max_achievable_saving = max((s.energy_saving_pct for s in opt.pareto_front), default=0.0)
            min_cost_on_front = min((s.incremental_cost_cny_m2 for s in opt.pareto_front), default=0.0)

            if max_achievable_saving < active_constraints.target_energy_saving_pct:
                # Root Cause A: Passive envelope physics ceiling in mild / cooling-dominated climate zone
                old_target = active_constraints.target_energy_saving_pct
                new_target = max(1.0, round(max_achievable_saving * 0.90, 1))
                active_constraints.target_energy_saving_pct = new_target
                if active_constraints.max_incremental_cost_cny_m2 < min_cost_on_front:
                    old_bud = active_constraints.max_incremental_cost_cny_m2
                    active_constraints.max_incremental_cost_cny_m2 = round(max(old_bud * 1.25, min_cost_on_front * 1.15), 1)
                note = (
                    f"Attempt {attempt} [Physics Ceiling]: climate '{site.climate_zone}' passive envelope max saving "
                    f"is {max_achievable_saving:.2f}% (< target {old_target:.1f}%) -> adjusted target to {new_target:.1f}% "
                    f"(budget cap {active_constraints.max_incremental_cost_cny_m2} CNY/m2; active HVAC/PV advised for further saving)"
                )
            else:
                # Root Cause B: Budget cap bottleneck
                old_budget = active_constraints.max_incremental_cost_cny_m2
                new_budget = round(old_budget * 1.30, 1)
                active_constraints.max_incremental_cost_cny_m2 = new_budget
                note = (
                    f"Attempt {attempt} [Budget Bottleneck]: infeasible under {old_budget} CNY/m2 for "
                    f"{active_constraints.target_energy_saving_pct:.1f}% saving -> relaxed budget to {new_budget} CNY/m2"
                )

            relaxed_notes.append(note)
            opt = run_matlab_optimization(
                bim=bim,
                site=site,
                constraints=active_constraints,
                work_dir=out_dir / f"matlab_work_retry{attempt}",
                config=self.config,
            )

        opt.relaxed_constraints.extend(relaxed_notes)
        opt_json_path = out_dir / "opt_result.json"
        opt_json_path.write_text(opt.model_dump_json(indent=2), encoding="utf-8")
        rec = next(
            (s for s in opt.pareto_front if s.solution_id == opt.recommended_solution_id),
            opt.pareto_front[0],
        )
        traces.append(
            AgentStepTrace(
                step_name="MATLAB_OPTIMIZE",
                status="repaired" if relaxed_notes else ("ok" if opt.feasible else "failed"),
                duration_sec=round(time.perf_counter() - t0, 3),
                summary=(
                    f"MATLAB {opt.solver_used}: EUI {opt.baseline_eui_kwh_m2} -> {rec.annual_eui_kwh_m2} kWh/m2a "
                    f"(-{rec.energy_saving_pct}%), cost={rec.incremental_cost_cny_m2} CNY/m2, "
                    f"MC P90={opt.robustness.p90_eui_kwh_m2}"
                ),
                repairs=relaxed_notes,
                artifacts={
                    "opt_result": str(opt_json_path),
                    "pareto_plot": opt.pareto_plot_path or "",
                },
            )
        )

        # State 5: BUILD_REVIT_PATCH
        t0 = time.perf_counter()
        patch_bundle = build_revit_patch_bundle(bim=bim, opt=opt)
        patch_path = out_dir / "revit_patch.json"
        patch_path.write_text(patch_bundle.model_dump_json(indent=2), encoding="utf-8")
        traces.append(
            AgentStepTrace(
                step_name="BUILD_REVIT_PATCH",
                status="ok",
                duration_sec=round(time.perf_counter() - t0, 3),
                summary=f"Generated {len(patch_bundle.patches)} Revit 2024 ElementId parameter patches",
                artifacts={"revit_patch": str(patch_path)},
            )
        )

        # State 6: GROUNDED_REPORT (+ anti-hallucination gate)
        t0 = time.perf_counter()
        report_md = self.llm.draft_report(user_prompt, active_constraints, bim, site, opt)
        check = verify_report_grounding(report_md, site, opt)
        report_repairs: list[str] = []
        if not check.passed:
            report_repairs.append(
                f"LLM draft failed groundedness gate ({len(check.mismatches)} mismatches) -> replaced with strict grounded report"
            )
            report_md = build_strict_grounded_report(user_prompt, active_constraints, bim, site, opt, rec)
            check = verify_report_grounding(report_md, site, opt)

        report_path = out_dir / "report.md"
        report_path.write_text(report_md, encoding="utf-8")
        traces.append(
            AgentStepTrace(
                step_name="GROUNDED_REPORT",
                status="repaired" if report_repairs else "ok",
                duration_sec=round(time.perf_counter() - t0, 3),
                summary=f"Groundedness check passed={check.passed} ({len(check.checked_metrics)} key metrics verified)",
                repairs=report_repairs,
                artifacts={"report_md": str(report_path)},
            )
        )

        result = PipelineRunResult(
            run_id=run_id,
            user_prompt=user_prompt,
            constraints=active_constraints,
            bim=bim,
            site=site,
            optimization=opt,
            revit_patch=patch_bundle,
            report_markdown=report_md,
            grounded_check=check,
            traces=traces,
            output_dir=str(out_dir),
        )
        (out_dir / "pipeline_result.json").write_text(
            json.dumps(result.model_dump(mode="json"), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return result
