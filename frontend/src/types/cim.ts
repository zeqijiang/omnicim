export type Orientation = "north" | "east" | "south" | "west";

export interface FacadeEnvelope {
  orientation: Orientation;
  gross_wall_area_m2: number;
  window_area_m2: number;
  wwr: number;
  u_wall_w_m2k: number;
  u_window_w_m2k: number;
  shgc: number;
  overhang_depth_m: number;
  inferred_fields: string[];
}

export interface RevitElementMapping {
  global_id: string;
  revit_element_id: string;
  ifc_class: string;
  name: string;
  orientation: string;
  editable_params: string[];
}

export interface BimExtractResult {
  ifc_path: string;
  schema_version: string;
  building_name: string;
  num_storeys: number;
  storey_height_m: number;
  total_height_m: number;
  footprint_area_m2: number;
  gross_floor_area_m2: number;
  roof_area_m2: number;
  u_roof_w_m2k: number;
  shape_factor: number;
  facades: Record<Orientation, FacadeEnvelope>;
  element_mappings: RevitElementMapping[];
  warnings: string[];
  repairs_applied: string[];
}

export interface FacadeObstruction {
  orientation: Orientation;
  max_obstruction_angle_deg: number;
  mean_obstruction_angle_deg: number;
  solar_reduction_factor: number;
  nearest_neighbor_dist_m: number | null;
  blocking_building_id: string | null;
}

export interface SiteContextResult {
  city: string;
  climate_zone: string;
  source_crs: string;
  working_crs: string;
  centroid_lon: number;
  centroid_lat: number;
  target_footprint_area_m2: number;
  min_parcel_setback_m: number | null;
  setback_compliant: boolean;
  neighbor_count: number;
  facade_obstructions: Record<Orientation, FacadeObstruction>;
  hdd18: number;
  cdd26: number;
  qgis_algorithms_used: string[];
  repairs_applied: string[];
}

export interface DesignVariables {
  wwr_south: number;
  wwr_north: number;
  wwr_east: number;
  wwr_west: number;
  u_wall_w_m2k: number;
  u_window_w_m2k: number;
  shgc_window: number;
  overhang_south_m: number;
  overhang_west_m: number;
}

export interface ParetoSolution {
  solution_id: number;
  annual_eui_kwh_m2: number;
  heating_eui_kwh_m2: number;
  cooling_eui_kwh_m2: number;
  lighting_eui_kwh_m2: number;
  incremental_cost_cny_m2: number;
  energy_saving_pct: number;
  payback_years: number;
  design: DesignVariables;
  is_recommended: boolean;
}

export interface MatlabOptResult {
  solver_used: string;
  feasible: boolean;
  relaxed_constraints: string[];
  baseline_eui_kwh_m2: number;
  baseline_heating_kwh_m2: number;
  baseline_cooling_kwh_m2: number;
  baseline_lighting_kwh_m2: number;
  recommended_solution_id: number;
  pareto_front: ParetoSolution[];
  robustness: {
    mc_samples: number;
    mean_eui_kwh_m2: number;
    std_eui_kwh_m2: number;
    p90_eui_kwh_m2: number;
    p10_saving_pct: number;
    prob_meet_target_pct: number;
  };
  pareto_plot_path: string | null;
  runtime_sec: number;
}

export interface RevitParamPatchItem {
  revit_element_id: string;
  global_id: string;
  ifc_class: string;
  element_name: string;
  orientation: string;
  action: string;
  parameter_updates: Record<string, number | string>;
  reason: string;
}

export interface RevitPatchBundle {
  generated_at: string;
  source_ifc: string;
  recommended_solution_id: number;
  expected_energy_saving_pct: number;
  incremental_cost_cny_m2: number;
  patches: RevitParamPatchItem[];
}

export interface AgentStepTrace {
  step_name: string;
  status: "ok" | "repaired" | "failed" | "running" | "pending";
  duration_sec: number;
  summary: string;
  repairs?: string[];
}

export interface PipelineRunResult {
  run_id: string;
  user_prompt: string;
  constraints: {
    city: string;
    climate_zone: string;
    max_incremental_cost_cny_m2: number;
    target_energy_saving_pct: number;
    preference: string;
  };
  bim: BimExtractResult;
  site: SiteContextResult;
  optimization: MatlabOptResult;
  revit_patch: RevitPatchBundle;
  report_markdown: string;
  grounded_check: {
    passed: boolean;
    checked_metrics: Record<string, string>;
    mismatches: string[];
  };
  traces: AgentStepTrace[];
}

export interface RunListItem {
  run_id: string;
  building_name: string;
  city: string;
  baseline_eui: number;
  recommended_eui: number;
  saving_pct: number;
  cost_cny_m2: number;
  grounded_passed: boolean;
}

export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: string;
      coordinates: unknown;
    };
  }>;
}

export interface RunDetailPayload {
  result: PipelineRunResult;
  site_geometry_utm: {
    buildings: GeoJsonFeatureCollection | null;
    parcel: GeoJsonFeatureCollection | null;
  };
  plot_rel_path?: string;
}

export interface BenchmarkMetricGroup {
  success_rate_pct: number;
  fault_recovery_rate_pct: number;
  grounded_pass_rate_pct: number;
  avg_saving_pct: number;
  avg_runtime_sec: number;
}

export interface BenchmarkSummary {
  benchmark: string;
  mode: string;
  generated_at: string;
  total_cases: number;
  full_suite_defined_cases: number;
  climate_zones: string[];
  comparison: Record<string, BenchmarkMetricGroup>;
  cases: Array<{
    case_id: string;
    city: string;
    climate_zone: string;
    description: string;
    baseline_eui: number;
    opt_eui: number;
    saving_pct: number;
    cost_cny_m2: number;
    p90_eui: number;
    repairs: string[];
    omni_ok: boolean;
    b2_ok: boolean;
    runtime_sec: number;
  }>;
}

export interface StaticDemoBundle {
  runs_index: RunListItem[];
  runs_detail: Record<string, RunDetailPayload>;
  benchmark: BenchmarkSummary | null;
}
