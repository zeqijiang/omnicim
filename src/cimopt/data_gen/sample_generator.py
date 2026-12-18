from __future__ import annotations

import json
import math
from pathlib import Path
import ifcopenshell
import ifcopenshell.api


def generate_sample_ifc(output_path: Path, omit_thermal_pset: bool = False) -> Path:
    """Create a realistic IFC4 5-storey teaching/office building with Revit-style ElementIds."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    model = ifcopenshell.api.run("project.create_file", version="IFC4")
    project = ifcopenshell.api.run("root.create_entity", model, ifc_class="IfcProject", name="XAUAT Green Academic Hub")
    ifcopenshell.api.run("unit.assign_unit", model, length={"is_metric": True, "raw": "METERS"})

    site = ifcopenshell.api.run("root.create_entity", model, ifc_class="IfcSite", name="Xi'an Yanta Campus Plot")
    building = ifcopenshell.api.run("root.create_entity", model, ifc_class="IfcBuilding", name="Academic Innovation Building A")
    ifcopenshell.api.run("aggregate.assign_object", model, relating_object=project, products=[site])
    ifcopenshell.api.run("aggregate.assign_object", model, relating_object=site, products=[building])

    num_storeys = 5
    storey_h = 3.9
    length_ew = 42.0  # South / North facade length (m)
    depth_ns = 18.0   # East / West facade length (m)

    pset_bldg = ifcopenshell.api.run("pset.add_pset", model, product=building, name="Pset_CIMOptBuilding")
    ifcopenshell.api.run(
        "pset.edit_pset",
        model,
        pset=pset_bldg,
        properties={
            "FootprintArea": round(length_ew * depth_ns, 2),
            "StoreyHeight": storey_h,
            "NumberOfStoreys": num_storeys,
            "AzimuthDeg": 0.0,
        },
    )

    storeys = []
    for i in range(num_storeys):
        st = ifcopenshell.api.run("root.create_entity", model, ifc_class="IfcBuildingStorey", name=f"Level {i + 1}")
        st.Elevation = round(i * storey_h, 2)
        ifcopenshell.api.run("aggregate.assign_object", model, relating_object=building, products=[st])
        storeys.append(st)

    # Facade baseline design: high West/South WWR and weak envelope -> clear optimization room
    facade_specs = {
        "south": {"wall_len": length_ew, "wwr": 0.52, "u_wall": 0.62, "u_win": 2.60, "shgc": 0.58, "overhang": 0.20},
        "north": {"wall_len": length_ew, "wwr": 0.34, "u_wall": 0.62, "u_win": 2.60, "shgc": 0.52, "overhang": 0.00},
        "east":  {"wall_len": depth_ns,  "wwr": 0.42, "u_wall": 0.62, "u_win": 2.60, "shgc": 0.56, "overhang": 0.15},
        "west":  {"wall_len": depth_ns,  "wwr": 0.46, "u_wall": 0.62, "u_win": 2.60, "shgc": 0.60, "overhang": 0.10},
    }

    revit_id_counter = 310001

    for idx, storey in enumerate(storeys, start=1):
        for orient, spec in facade_specs.items():
            gross_wall_area = round(spec["wall_len"] * storey_h, 2)
            win_area = round(gross_wall_area * spec["wwr"], 2)

            wall = ifcopenshell.api.run(
                "root.create_entity",
                model,
                ifc_class="IfcWall",
                name=f"ExtWall_{orient.capitalize()}_L{idx}",
            )
            wall.Tag = str(revit_id_counter)
            revit_id_counter += 1
            ifcopenshell.api.run("spatial.assign_container", model, relating_structure=storey, products=[wall])

            wall_qto = ifcopenshell.api.run("pset.add_qto", model, product=wall, name="Qto_WallBaseQuantities")
            ifcopenshell.api.run(
                "pset.edit_qto",
                model,
                qto=wall_qto,
                properties={"GrossSideArea": gross_wall_area, "Length": spec["wall_len"], "Height": storey_h},
            )
            wall_common = ifcopenshell.api.run("pset.add_pset", model, product=wall, name="Pset_WallCommon")
            wall_props = {"IsExternal": True, "Reference": f"EXT-{orient.upper()}"}
            if not omit_thermal_pset:
                wall_props["ThermalTransmittance"] = spec["u_wall"]
            ifcopenshell.api.run("pset.edit_pset", model, pset=wall_common, properties=wall_props)

            window = ifcopenshell.api.run(
                "root.create_entity",
                model,
                ifc_class="IfcWindow",
                name=f"CurtainWin_{orient.capitalize()}_L{idx}",
            )
            window.Tag = str(revit_id_counter)
            revit_id_counter += 1
            ifcopenshell.api.run("spatial.assign_container", model, relating_structure=storey, products=[window])

            win_qto = ifcopenshell.api.run("pset.add_qto", model, product=window, name="Qto_WindowBaseQuantities")
            ifcopenshell.api.run("pset.edit_qto", model, qto=win_qto, properties={"Area": win_area})
            win_common = ifcopenshell.api.run("pset.add_pset", model, product=window, name="Pset_WindowCommon")
            win_props = {"IsExternal": True, "Reference": f"WIN-{orient.upper()}"}
            if not omit_thermal_pset:
                win_props["ThermalTransmittance"] = spec["u_win"]
            ifcopenshell.api.run("pset.edit_pset", model, pset=win_common, properties=win_props)

            if not omit_thermal_pset:
                win_thermal = ifcopenshell.api.run("pset.add_pset", model, product=window, name="Pset_CIMOptThermal")
                ifcopenshell.api.run(
                    "pset.edit_pset",
                    model,
                    pset=win_thermal,
                    properties={
                        "Orientation": orient,
                        "SHGC": spec["shgc"],
                        "OverhangDepthM": spec["overhang"],
                    },
                )

    roof = ifcopenshell.api.run("root.create_entity", model, ifc_class="IfcRoof", name="Main_Flat_Roof")
    roof.Tag = str(revit_id_counter)
    ifcopenshell.api.run("spatial.assign_container", model, relating_structure=storeys[-1], products=[roof])
    roof_qto = ifcopenshell.api.run("pset.add_qto", model, product=roof, name="Qto_RoofBaseQuantities")
    ifcopenshell.api.run("pset.edit_qto", model, qto=roof_qto, properties={"GrossArea": round(length_ew * depth_ns, 2)})
    roof_common = ifcopenshell.api.run("pset.add_pset", model, product=roof, name="Pset_RoofCommon")
    roof_props = {"IsExternal": True}
    if not omit_thermal_pset:
        roof_props["ThermalTransmittance"] = 0.42
    ifcopenshell.api.run("pset.edit_pset", model, pset=roof_common, properties=roof_props)

    model.write(str(output_path))
    return output_path


def _rect_lonlat(center_lon: float, center_lat: float, dx_m: float, dy_m: float, w_m: float, h_m: float) -> list[list[float]]:
    """Build a WGS84 rectangle polygon offset (dx_m, dy_m) from center in meters."""
    m_per_deg_lat = 111_320.0
    m_per_deg_lon = 111_320.0 * math.cos(math.radians(center_lat))

    def pt(x_m: float, y_m: float) -> list[float]:
        return [
            round(center_lon + (dx_m + x_m) / m_per_deg_lon, 7),
            round(center_lat + (dy_m + y_m) / m_per_deg_lat, 7),
        ]

    hw, hh = w_m / 2.0, h_m / 2.0
    return [pt(-hw, -hh), pt(hw, -hh), pt(hw, hh), pt(-hw, hh), pt(-hw, -hh)]


def generate_sample_site_geojson(
    output_dir: Path,
    inject_invalid_geometry: bool = False,
) -> tuple[Path, Path]:
    """Generate a realistic Xi'an campus plot GeoJSON (WGS84) with surrounding buildings & parcel."""
    output_dir.mkdir(parents=True, exist_ok=True)
    # Xi'an Yanta campus area (EPSG:4326 -> intentionally triggers UTM Zone 49N reprojection)
    lon0, lat0 = 108.9625, 34.2312

    target_ring = _rect_lonlat(lon0, lat0, 0.0, 0.0, 42.0, 18.0)
    if inject_invalid_geometry:
        # Bowtie self-intersection on a neighbor to test automatic QGIS geometry repair
        pass

    buildings = [
        {
            "type": "Feature",
            "properties": {
                "id": "TARGET_BLDG_A",
                "name": "Academic Innovation Building A",
                "role": "target",
                "height_m": 19.5,
                "storeys": 5,
            },
            "geometry": {"type": "Polygon", "coordinates": [target_ring]},
        },
        {
            "type": "Feature",
            "properties": {"id": "NB_SOUTH_HIGH", "name": "South Research Tower", "role": "neighbor", "height_m": 44.0, "storeys": 12},
            "geometry": {"type": "Polygon", "coordinates": [_rect_lonlat(lon0, lat0, -6.0, -34.0, 38.0, 16.0)]},
        },
        {
            "type": "Feature",
            "properties": {"id": "NB_WEST_TOWER", "name": "West Dormitory Tower", "role": "neighbor", "height_m": 36.0, "storeys": 10},
            "geometry": {"type": "Polygon", "coordinates": [_rect_lonlat(lon0, lat0, -40.0, -2.0, 16.0, 28.0)]},
        },
        {
            "type": "Feature",
            "properties": {"id": "NB_EAST_LAB", "name": "East Structural Lab", "role": "neighbor", "height_m": 24.0, "storeys": 6},
            "geometry": {"type": "Polygon", "coordinates": [_rect_lonlat(lon0, lat0, 42.0, 4.0, 18.0, 26.0)]},
        },
        {
            "type": "Feature",
            "properties": {"id": "NB_NORTH_LIB", "name": "North Library Wing", "role": "neighbor", "height_m": 28.0, "storeys": 7},
            "geometry": {"type": "Polygon", "coordinates": [_rect_lonlat(lon0, lat0, 4.0, 36.0, 46.0, 18.0)]},
        },
        {
            "type": "Feature",
            "properties": {"id": "NB_SW_HALL", "name": "Southwest Lecture Hall", "role": "neighbor", "height_m": 22.0, "storeys": 5},
            "geometry": {"type": "Polygon", "coordinates": [_rect_lonlat(lon0, lat0, -36.0, -30.0, 20.0, 18.0)]},
        },
    ]

    if inject_invalid_geometry:
        # Swap vertices 2 and 3 of NB_EAST_LAB to produce a classic self-intersecting bowtie polygon
        ring = buildings[3]["geometry"]["coordinates"][0]
        buildings[3]["geometry"]["coordinates"][0] = [ring[0], ring[2], ring[1], ring[3], ring[0]]

    buildings_path = output_dir / "site_buildings.geojson"
    buildings_fc = {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "EPSG:4326"}},
        "features": buildings,
    }
    buildings_path.write_text(json.dumps(buildings_fc, indent=2), encoding="utf-8")

    parcel_path = output_dir / "site_parcel.geojson"
    parcel_fc = {
        "type": "FeatureCollection",
        "crs": {"type": "name", "properties": {"name": "EPSG:4326"}},
        "features": [
            {
                "type": "Feature",
                "properties": {"id": "PARCEL_01", "name": "Project Redline Parcel", "zone": "Educational"},
                "geometry": {"type": "Polygon", "coordinates": [_rect_lonlat(lon0, lat0, 0.0, 0.0, 62.0, 34.0)]},
            }
        ],
    }
    parcel_path.write_text(json.dumps(parcel_fc, indent=2), encoding="utf-8")
    return buildings_path, parcel_path


def generate_all_samples(base_dir: Path) -> dict[str, Path]:
    ifc_normal = generate_sample_ifc(base_dir / "sample_building.ifc", omit_thermal_pset=False)
    ifc_missing = generate_sample_ifc(base_dir / "sample_building_missing_pset.ifc", omit_thermal_pset=True)
    bldg_geo, parcel_geo = generate_sample_site_geojson(base_dir, inject_invalid_geometry=False)
    bldg_bad, _ = generate_sample_site_geojson(base_dir / "faulty_site", inject_invalid_geometry=True)
    return {
        "ifc_normal": ifc_normal,
        "ifc_missing_pset": ifc_missing,
        "site_buildings": bldg_geo,
        "site_parcel": parcel_geo,
        "site_buildings_invalid": bldg_bad,
    }
