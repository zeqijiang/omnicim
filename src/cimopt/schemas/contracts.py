from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field


Orientation = Literal["north", "east", "south", "west"]
ClimateZone = Literal["severe_cold", "cold", "hot_summer_cold_winter", "hot_summer_warm_winter", "mild"]


class OptimizationConstraints(BaseModel):
    """Structured engineering goals and GB 55015 / budget constraints parsed from user prompt."""

    city: str = "Xi'an"
    climate_zone: ClimateZone = "cold"
    max_incremental_cost_cny_m2: float = Field(default=260.0, gt=0)
    target_energy_saving_pct: float = Field(default=15.0, ge=0, le=80)
    min_daylight_wwr_south: float = Field(default=0.25, ge=0.05, le=0.70)
    max_wwr_by_orientation: dict[Orientation, float] = Field(
        default_factory=lambda: {
            "north": 0.40,
            "east": 0.45,
            "south": 0.55,
            "west": 0.40,
        }
    )
    max_u_wall_w_m2k: float = Field(default=0.45, gt=0.1, le=2.0)
    max_u_window_w_m2k: float = Field(default=2.00, gt=0.5, le=5.0)
    min_setback_m: float = Field(default=6.0, ge=0.0)
    preference: Literal["balanced", "min_energy", "min_cost"] = "balanced"
    mc_samples: int = Field(default=600, ge=100, le=5000)


class FacadeEnvelope(BaseModel):
    orientation: Orientation
    gross_wall_area_m2: float = Field(gt=0)
    window_area_m2: float = Field(ge=0)
    wwr: float = Field(ge=0, le=1)
    u_wall_w_m2k: float = Field(gt=0)
    u_window_w_m2k: float = Field(gt=0)
    shgc: float = Field(gt=0, le=1)
    overhang_depth_m: float = Field(ge=0)
    inferred_fields: list[str] = Field(default_factory=list)


class RevitElementMapping(BaseModel):
    global_id: str
    revit_element_id: str
    ifc_class: str
    name: str
    orientation: Orientation | Literal["roof", "general"]
    editable_params: list[str] = Field(default_factory=list)


class BimExtractResult(BaseModel):
    ifc_path: str
    schema_version: str
    building_name: str
    num_storeys: int
    storey_height_m: float
    total_height_m: float
    footprint_area_m2: float
    gross_floor_area_m2: float
    roof_area_m2: float
    u_roof_w_m2k: float
    shape_factor: float
    facades: dict[Orientation, FacadeEnvelope]
    element_mappings: list[RevitElementMapping]
    warnings: list[str] = Field(default_factory=list)
    repairs_applied: list[str] = Field(default_factory=list)


class FacadeObstruction(BaseModel):
    orientation: Orientation
    max_obstruction_angle_deg: float = Field(ge=0, le=90)
    mean_obstruction_angle_deg: float = Field(ge=0, le=90)
    solar_reduction_factor: float = Field(gt=0, le=1)
    nearest_neighbor_dist_m: float | None = None
    blocking_building_id: str | None = None


class SiteContextResult(BaseModel):
    city: str
    climate_zone: ClimateZone
    source_crs: str
    working_crs: str
    centroid_lon: float
    centroid_lat: float
    target_footprint_area_m2: float
    min_parcel_setback_m: float | None = None
    setback_compliant: bool = True
    neighbor_count: int
    facade_obstructions: dict[Orientation, FacadeObstruction]
    hdd18: float
    cdd26: float
    annual_solar_kwh_m2: dict[Orientation, float]
    qgis_algorithms_used: list[str] = Field(default_factory=list)
    repairs_applied: list[str] = Field(default_factory=list)
    exported_geojson_path: str | None = None


class DesignVariables(BaseModel):
    wwr_south: float
    wwr_north: float
    wwr_east: float
    wwr_west: float
    u_wall_w_m2k: float
    u_window_w_m2k: float
    shgc_window: float
    overhang_south_m: float
    overhang_west_m: float


class ParetoSolution(BaseModel):
    solution_id: int
    annual_eui_kwh_m2: float
    heating_eui_kwh_m2: float
    cooling_eui_kwh_m2: float
    lighting_eui_kwh_m2: float
    incremental_cost_cny_m2: float
    energy_saving_pct: float
    payback_years: float
    design: DesignVariables
    is_recommended: bool = False


class RobustnessStats(BaseModel):
    mc_samples: int
    mean_eui_kwh_m2: float
    std_eui_kwh_m2: float
    p90_eui_kwh_m2: float
    p10_saving_pct: float
    prob_meet_target_pct: float


class MatlabOptResult(BaseModel):
    solver_used: str
    feasible: bool
    relaxed_constraints: list[str] = Field(default_factory=list)
    baseline_eui_kwh_m2: float
    baseline_heating_kwh_m2: float
    baseline_cooling_kwh_m2: float
    baseline_lighting_kwh_m2: float
    recommended_solution_id: int
    pareto_front: list[ParetoSolution]
    robustness: RobustnessStats
    pareto_plot_path: str | None = None
    runtime_sec: float


class RevitParamPatchItem(BaseModel):
    revit_element_id: str
    global_id: str
    ifc_class: str
    element_name: str
    orientation: str
    action: Literal["update_parameters", "highlight_review"]
    parameter_updates: dict[str, float | str]
    reason: str


class RevitPatchBundle(BaseModel):
    generated_at: str = Field(default_factory=lambda: datetime.now().isoformat(timespec="seconds"))
    source_ifc: str
    recommended_solution_id: int
    expected_energy_saving_pct: float
    incremental_cost_cny_m2: float
    patches: list[RevitParamPatchItem]


class AgentStepTrace(BaseModel):
    step_name: str
    status: Literal["ok", "repaired", "failed"]
    duration_sec: float
    summary: str
    repairs: list[str] = Field(default_factory=list)
    artifacts: dict[str, str] = Field(default_factory=dict)


class GroundedCheckResult(BaseModel):
    passed: bool
    checked_metrics: dict[str, str]
    mismatches: list[str] = Field(default_factory=list)


class PipelineRunResult(BaseModel):
    run_id: str
    user_prompt: str
    constraints: OptimizationConstraints
    bim: BimExtractResult
    site: SiteContextResult
    optimization: MatlabOptResult
    revit_patch: RevitPatchBundle
    report_markdown: str
    grounded_check: GroundedCheckResult
    traces: list[AgentStepTrace]
    output_dir: str
