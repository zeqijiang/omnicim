from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
from cimopt.schemas.contracts import ClimateZone


@dataclass(frozen=True)
class BenchmarkCase:
    case_id: str
    city: str
    climate_zone: ClimateZone
    budget_cny_m2: float
    target_saving_pct: float
    preference: Literal["balanced", "min_energy", "min_cost"]
    fault_missing_pset: bool = False
    fault_invalid_geom: bool = False
    fault_geographic_crs: bool = True
    fault_infeasible_budget: bool = False
    description: str = ""

    @property
    def prompt(self) -> str:
        pref_cn = {"balanced": "兼顾能耗与成本", "min_energy": "追求最低能耗", "min_cost": "优先控制造价"}[self.preference]
        return (
            f"针对{self.city}校园教学楼，在增量改造成本不超过{self.budget_cny_m2:.0f}元/m2的前提下，"
            f"结合周边建筑遮挡优化各朝向窗墙比、保温与外遮阳，目标综合节能{self.target_saving_pct:.0f}%以上，{pref_cn}。"
        )

    @property
    def has_hard_fault(self) -> bool:
        return self.fault_missing_pset or self.fault_invalid_geom or self.fault_infeasible_budget


def get_full_36_cases() -> list[BenchmarkCase]:
    """36-case OmniCIM-Bench across 5 Chinese thermal climate zones and 4 engineering fault types."""
    zones: list[tuple[str, ClimateZone]] = [
        ("Xi'an", "cold"),
        ("Harbin", "severe_cold"),
        ("Shanghai", "hot_summer_cold_winter"),
        ("Guangzhou", "hot_summer_warm_winter"),
        ("Kunming", "mild"),
        ("Beijing", "cold"),
    ]
    fault_templates = [
        # (suffix, budget, saving, pref, missing_pset, invalid_geom, infeasible_flag, desc)
        ("clean_bal", 260.0, 15.0, "balanced", False, False, False, "Clean IFC + WGS84 site, balanced Pareto"),
        ("clean_ene", 300.0, 16.0, "min_energy", False, False, False, "Clean IFC + WGS84 site, min-energy"),
        ("miss_pset", 260.0, 15.0, "balanced", True, False, False, "Fault: IFC missing thermal Psets"),
        ("bad_geom", 260.0, 15.0, "balanced", False, True, False, "Fault: Self-intersecting neighbor polygon"),
        ("infeas_bud", 105.0, 16.0, "balanced", False, False, True, "Fault: Over-tight budget triggers infeasible relaxation"),
        ("compound", 110.0, 16.0, "min_cost", True, True, True, "Compound fault: missing Pset + bad geom + infeasible budget"),
    ]

    cases: list[BenchmarkCase] = []
    idx = 1
    for city, cz in zones:
        for suf, bud, sav, pref, mp, ig, inf, desc in fault_templates:
            cases.append(
                BenchmarkCase(
                    case_id=f"CIM-{idx:02d}-{city[:3].upper()}-{suf}",
                    city=city,
                    climate_zone=cz,
                    budget_cny_m2=bud,
                    target_saving_pct=sav,
                    preference=pref,  # type: ignore[arg-type]
                    fault_missing_pset=mp,
                    fault_invalid_geom=ig,
                    fault_geographic_crs=True,
                    fault_infeasible_budget=inf,
                    description=desc,
                )
            )
            idx += 1
    return cases


def get_benchmark_cases(mode: Literal["quick", "full"] = "quick") -> list[BenchmarkCase]:
    all_cases = get_full_36_cases()
    if mode == "full":
        return all_cases
    # Quick representative 6-case suite covering all 5 climate zones & all 4 fault categories
    selected_ids = {
        "CIM-01-XI'-clean_bal",
        "CIM-03-XI'-miss_pset",
        "CIM-10-HAR-bad_geom",
        "CIM-17-SHA-infeas_bud",
        "CIM-24-GUA-compound",
        "CIM-25-KUN-clean_bal",
    }
    return [c for c in all_cases if c.case_id in selected_ids]
