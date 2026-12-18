from __future__ import annotations

from collections import defaultdict
from pathlib import Path
import ifcopenshell
import ifcopenshell.util.element as ifc_elem

from cimopt.schemas.contracts import (
    BimExtractResult,
    ClimateZone,
    FacadeEnvelope,
    Orientation,
    RevitElementMapping,
)

# GB 55015 baseline fallback thermal properties when IFC omits Pset values
CLIMATE_DEFAULT_THERMAL: dict[ClimateZone, dict[str, float]] = {
    "severe_cold": {"u_wall": 0.45, "u_window": 2.20, "u_roof": 0.35, "shgc": 0.55, "overhang": 0.10},
    "cold": {"u_wall": 0.60, "u_window": 2.60, "u_roof": 0.45, "shgc": 0.55, "overhang": 0.15},
    "hot_summer_cold_winter": {"u_wall": 0.80, "u_window": 2.80, "u_roof": 0.50, "shgc": 0.48, "overhang": 0.30},
    "hot_summer_warm_winter": {"u_wall": 1.00, "u_window": 3.00, "u_roof": 0.60, "shgc": 0.40, "overhang": 0.45},
    "mild": {"u_wall": 0.90, "u_window": 2.80, "u_roof": 0.55, "shgc": 0.50, "overhang": 0.25},
}

ORIENTATIONS: tuple[Orientation, ...] = ("north", "east", "south", "west")


def _infer_orientation(name: str, psets: dict) -> Orientation | None:
    thermal = psets.get("Pset_CIMOptThermal", {})
    raw_o = str(thermal.get("Orientation", "")).strip().lower()
    if raw_o in ORIENTATIONS:
        return raw_o  # type: ignore[return-value]

    tokens = (name or "").lower()
    for pset_val in psets.values():
        if isinstance(pset_val, dict):
            ref = str(pset_val.get("Reference", "")).lower()
            tokens += " " + ref

    for o in ORIENTATIONS:
        if o in tokens:
            return o
    return None


def _get_float(psets: dict, candidates: list[tuple[str, str]]) -> float | None:
    for pset_name, prop_name in candidates:
        block = psets.get(pset_name)
        if isinstance(block, dict) and prop_name in block and block[prop_name] is not None:
            try:
                return float(block[prop_name])
            except (TypeError, ValueError):
                pass
    return None


def extract_bim_from_ifc(
    ifc_path: Path,
    climate_zone: ClimateZone = "cold",
) -> BimExtractResult:
    """Parse IFC2x3/IFC4 building envelope geometry, thermal Psets, and Revit ElementId map."""
    if not ifc_path.exists():
        raise FileNotFoundError(f"IFC file not found: {ifc_path}")

    model = ifcopenshell.open(str(ifc_path))
    defaults = CLIMATE_DEFAULT_THERMAL[climate_zone]
    warnings: list[str] = []
    repairs: list[str] = []

    buildings = model.by_type("IfcBuilding")
    building = buildings[0] if buildings else None
    building_name = getattr(building, "Name", None) or ifc_path.stem
    bldg_psets = ifc_elem.get_psets(building) if building else {}

    storeys = model.by_type("IfcBuildingStorey")
    num_storeys = len(storeys) if storeys else int(
        _get_float(bldg_psets, [("Pset_CIMOptBuilding", "NumberOfStoreys")]) or 1
    )

    storey_h = _get_float(bldg_psets, [("Pset_CIMOptBuilding", "StoreyHeight")])
    if storey_h is None:
        elevs = sorted([float(s.Elevation) for s in storeys if getattr(s, "Elevation", None) is not None])
        if len(elevs) >= 2:
            diffs = [elevs[i + 1] - elevs[i] for i in range(len(elevs) - 1) if elevs[i + 1] > elevs[i]]
            storey_h = sum(diffs) / len(diffs) if diffs else 3.6
        else:
            storey_h = 3.6
            repairs.append("IFC missing storey height -> defaulted to 3.6m")

    wall_areas: dict[Orientation, float] = defaultdict(float)
    wall_u_weighted: dict[Orientation, float] = defaultdict(float)
    wall_u_missing: set[Orientation] = set()

    win_areas: dict[Orientation, float] = defaultdict(float)
    win_u_weighted: dict[Orientation, float] = defaultdict(float)
    win_shgc_weighted: dict[Orientation, float] = defaultdict(float)
    win_oh_weighted: dict[Orientation, float] = defaultdict(float)
    win_u_missing: set[Orientation] = set()
    win_shgc_missing: set[Orientation] = set()
    win_oh_missing: set[Orientation] = set()

    mappings: list[RevitElementMapping] = []

    for wall in model.by_type("IfcWall"):
        psets = ifc_elem.get_psets(wall)
        is_ext = psets.get("Pset_WallCommon", {}).get("IsExternal", True)
        if is_ext is False:
            continue
        orient = _infer_orientation(wall.Name or "", psets)
        if orient is None:
            continue
        area = _get_float(
            psets,
            [
                ("Qto_WallBaseQuantities", "GrossSideArea"),
                ("Qto_WallBaseQuantities", "NetSideArea"),
                ("BaseQuantities", "GrossSideArea"),
            ],
        )
        if area is None or area <= 0:
            length = _get_float(psets, [("Qto_WallBaseQuantities", "Length")]) or 10.0
            height = _get_float(psets, [("Qto_WallBaseQuantities", "Height")]) or storey_h
            area = length * height
            repairs.append(f"Wall {wall.Name} missing GrossSideArea -> estimated {area:.1f} m2")

        u_val = _get_float(psets, [("Pset_WallCommon", "ThermalTransmittance")])
        if u_val is None or u_val <= 0:
            u_val = defaults["u_wall"]
            wall_u_missing.add(orient)

        wall_areas[orient] += area
        wall_u_weighted[orient] += area * u_val

        mappings.append(
            RevitElementMapping(
                global_id=wall.GlobalId,
                revit_element_id=str(getattr(wall, "Tag", None) or wall.id()),
                ifc_class="IfcWall",
                name=wall.Name or f"Wall_{wall.id()}",
                orientation=orient,
                editable_params=["ThermalTransmittance", "CIMOpt_InsulationThickness_mm", "Comments"],
            )
        )

    for win in model.by_type("IfcWindow"):
        psets = ifc_elem.get_psets(win)
        orient = _infer_orientation(win.Name or "", psets)
        if orient is None:
            continue
        area = _get_float(
            psets,
            [
                ("Qto_WindowBaseQuantities", "Area"),
                ("BaseQuantities", "Area"),
            ],
        )
        if area is None or area <= 0:
            w = float(getattr(win, "OverallWidth", 0.0) or 1.8)
            h = float(getattr(win, "OverallHeight", 0.0) or 1.8)
            area = w * h

        u_val = _get_float(psets, [("Pset_WindowCommon", "ThermalTransmittance")])
        if u_val is None or u_val <= 0:
            u_val = defaults["u_window"]
            win_u_missing.add(orient)

        shgc = _get_float(
            psets,
            [
                ("Pset_CIMOptThermal", "SHGC"),
                ("Pset_WindowCommon", "SolarHeatGainCoefficient"),
            ],
        )
        if shgc is None or shgc <= 0:
            shgc = defaults["shgc"]
            win_shgc_missing.add(orient)

        oh = _get_float(psets, [("Pset_CIMOptThermal", "OverhangDepthM")])
        if oh is None or oh < 0:
            oh = defaults["overhang"]
            win_oh_missing.add(orient)

        win_areas[orient] += area
        win_u_weighted[orient] += area * u_val
        win_shgc_weighted[orient] += area * shgc
        win_oh_weighted[orient] += area * oh

        mappings.append(
            RevitElementMapping(
                global_id=win.GlobalId,
                revit_element_id=str(getattr(win, "Tag", None) or win.id()),
                ifc_class="IfcWindow",
                name=win.Name or f"Window_{win.id()}",
                orientation=orient,
                editable_params=[
                    "Target_WWR",
                    "ThermalTransmittance",
                    "SHGC",
                    "OverhangDepthM",
                    "Comments",
                ],
            )
        )

    # Roof extraction
    roof_area = 0.0
    roof_u_sum = 0.0
    roof_u_missing = False
    for roof in model.by_type("IfcRoof"):
        psets = ifc_elem.get_psets(roof)
        area = _get_float(
            psets,
            [
                ("Qto_RoofBaseQuantities", "GrossArea"),
                ("Qto_RoofBaseQuantities", "NetArea"),
            ],
        ) or 0.0
        u_r = _get_float(psets, [("Pset_RoofCommon", "ThermalTransmittance")])
        if u_r is None or u_r <= 0:
            u_r = defaults["u_roof"]
            roof_u_missing = True
        roof_area += area
        roof_u_sum += area * u_r
        mappings.append(
            RevitElementMapping(
                global_id=roof.GlobalId,
                revit_element_id=str(getattr(roof, "Tag", None) or roof.id()),
                ifc_class="IfcRoof",
                name=roof.Name or f"Roof_{roof.id()}",
                orientation="roof",
                editable_params=["ThermalTransmittance", "Comments"],
            )
        )

    footprint = _get_float(bldg_psets, [("Pset_CIMOptBuilding", "FootprintArea")]) or roof_area
    if footprint <= 0:
        footprint = 600.0
        repairs.append("IFC missing FootprintArea/RoofArea -> fallback to 600.0 m2")
    if roof_area <= 0:
        roof_area = footprint
    u_roof = (roof_u_sum / roof_area) if roof_u_sum > 0 else defaults["u_roof"]
    if roof_u_missing:
        repairs.append(f"IFC missing Roof ThermalTransmittance -> filled GB 55015 default ({defaults['u_roof']} W/m2K)")

    if wall_u_missing:
        repairs.append(
            f"IFC missing Wall U-value on {sorted(wall_u_missing)} -> filled climate-zone default ({defaults['u_wall']} W/m2K)"
        )
    if win_u_missing or win_shgc_missing or win_oh_missing:
        repairs.append(
            "IFC missing Window thermal/shading Pset -> filled GB 55015 defaults "
            f"(U={defaults['u_window']}, SHGC={defaults['shgc']}, Overhang={defaults['overhang']}m)"
        )

    facades: dict[Orientation, FacadeEnvelope] = {}
    total_wall_area = 0.0
    for o in ORIENTATIONS:
        wa = wall_areas[o]
        if wa <= 0:
            wa = round((footprint ** 0.5) * storey_h * num_storeys, 2)
            warnings.append(f"Facade {o} had zero wall area in IFC; estimated {wa} m2")
        total_wall_area += wa

        wina = min(win_areas[o], wa * 0.85)
        wwr = round(wina / wa, 4) if wa > 0 else 0.30
        u_wall = round(wall_u_weighted[o] / wall_areas[o], 3) if wall_areas[o] > 0 else defaults["u_wall"]
        u_win = round(win_u_weighted[o] / win_areas[o], 3) if win_areas[o] > 0 else defaults["u_window"]
        shgc = round(win_shgc_weighted[o] / win_areas[o], 3) if win_areas[o] > 0 else defaults["shgc"]
        oh = round(win_oh_weighted[o] / win_areas[o], 3) if win_areas[o] > 0 else defaults["overhang"]

        inferred: list[str] = []
        if o in wall_u_missing:
            inferred.append("u_wall_w_m2k")
        if o in win_u_missing:
            inferred.append("u_window_w_m2k")
        if o in win_shgc_missing:
            inferred.append("shgc")
        if o in win_oh_missing:
            inferred.append("overhang_depth_m")

        facades[o] = FacadeEnvelope(
            orientation=o,
            gross_wall_area_m2=round(wa, 2),
            window_area_m2=round(wina, 2),
            wwr=wwr,
            u_wall_w_m2k=u_wall,
            u_window_w_m2k=u_win,
            shgc=shgc,
            overhang_depth_m=oh,
            inferred_fields=inferred,
        )

    total_height = round(storey_h * num_storeys, 2)
    gfa = round(footprint * num_storeys, 2)
    volume = footprint * total_height
    shape_factor = round((total_wall_area + roof_area) / volume, 4) if volume > 0 else 0.30

    return BimExtractResult(
        ifc_path=str(ifc_path),
        schema_version=model.schema,
        building_name=building_name,
        num_storeys=num_storeys,
        storey_height_m=round(storey_h, 2),
        total_height_m=total_height,
        footprint_area_m2=round(footprint, 2),
        gross_floor_area_m2=gfa,
        roof_area_m2=round(roof_area, 2),
        u_roof_w_m2k=round(u_roof, 3),
        shape_factor=shape_factor,
        facades=facades,
        element_mappings=mappings,
        warnings=warnings,
        repairs_applied=repairs,
    )
