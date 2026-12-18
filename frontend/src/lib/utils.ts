import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { BimExtractResult, MatlabOptResult, RevitPatchBundle } from "../types/cim";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function buildRevitPatchClientSide(
  bim: BimExtractResult,
  opt: MatlabOptResult,
  solId: number
): RevitPatchBundle {
  const sol = opt.pareto_front.find((s) => s.solution_id === solId) || opt.pareto_front[0];
  const d = sol.design;
  const targetWwr: Record<string, number> = {
    south: d.wwr_south,
    north: d.wwr_north,
    east: d.wwr_east,
    west: d.wwr_west,
  };
  const targetOh: Record<string, number> = {
    south: d.overhang_south_m,
    north: 0.0,
    east: 0.15,
    west: d.overhang_west_m,
  };

  const patches: RevitPatchBundle["patches"] = [];
  for (const elem of bim.element_mappings || []) {
    const o = elem.orientation;
    if (elem.ifc_class === "IfcWall" && targetWwr[o] !== undefined) {
      const baseU = bim.facades[o as keyof BimExtractResult["facades"]].u_wall_w_m2k;
      if (Math.abs(baseU - d.u_wall_w_m2k) >= 0.02) {
        patches.push({
          revit_element_id: elem.revit_element_id,
          global_id: elem.global_id,
          ifc_class: elem.ifc_class,
          element_name: elem.name,
          orientation: o,
          action: "update_parameters",
          parameter_updates: {
            ThermalTransmittance: d.u_wall_w_m2k,
            Comments: `[OmniCIM Sol#${sol.solution_id}] Upgrade wall U: ${baseU.toFixed(2)} -> ${d.u_wall_w_m2k.toFixed(2)} W/m2K`,
          },
          reason: `Reduce envelope thermal loss (${baseU.toFixed(2)} -> ${d.u_wall_w_m2k.toFixed(2)} W/m2K)`,
        });
      }
    } else if (elem.ifc_class === "IfcWindow" && targetWwr[o] !== undefined) {
      const baseF = bim.facades[o as keyof BimExtractResult["facades"]];
      const newWwr = targetWwr[o];
      const newOh = targetOh[o];
      patches.push({
        revit_element_id: elem.revit_element_id,
        global_id: elem.global_id,
        ifc_class: elem.ifc_class,
        element_name: elem.name,
        orientation: o,
        action: "update_parameters",
        parameter_updates: {
          Target_WWR: newWwr,
          ThermalTransmittance: d.u_window_w_m2k,
          SHGC: d.shgc_window,
          OverhangDepthM: newOh,
          Comments: `[OmniCIM Sol#${sol.solution_id}] WWR ${baseF.wwr.toFixed(2)}->${newWwr.toFixed(2)}, U=${d.u_window_w_m2k.toFixed(2)}, SHGC=${d.shgc_window.toFixed(2)}, OH=${newOh.toFixed(2)}m`,
        },
        reason: `Optimize ${o} glazing & shading for site obstruction and ${sol.energy_saving_pct.toFixed(1)}% EUI reduction`,
      });
    }
  }

  return {
    generated_at: new Date().toISOString().slice(0, 19),
    source_ifc: bim.ifc_path,
    recommended_solution_id: sol.solution_id,
    expected_energy_saving_pct: sol.energy_saving_pct,
    incremental_cost_cny_m2: sol.incremental_cost_cny_m2,
    patches,
  };
}
