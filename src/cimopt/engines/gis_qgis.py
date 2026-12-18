from __future__ import annotations

import math
import subprocess
from pathlib import Path
import geopandas as gpd
from shapely.geometry import Point

from cimopt.config import AppConfig
from cimopt.schemas.contracts import (
    ClimateZone,
    FacadeObstruction,
    Orientation,
    SiteContextResult,
)

# Typical Chinese thermal climate zone meteorological parameters
CLIMATE_PRESETS: dict[ClimateZone, dict] = {
    "severe_cold": {
        "hdd18": 4650.0,
        "cdd26": 45.0,
        "solar": {"south": 1180.0, "east": 760.0, "west": 760.0, "north": 390.0},
    },
    "cold": {
        # Xi'an representative cold zone climate
        "hdd18": 2290.0,
        "cdd26": 195.0,
        "solar": {"south": 1060.0, "east": 740.0, "west": 755.0, "north": 410.0},
    },
    "hot_summer_cold_winter": {
        "hdd18": 1480.0,
        "cdd26": 310.0,
        "solar": {"south": 920.0, "east": 710.0, "west": 730.0, "north": 430.0},
    },
    "hot_summer_warm_winter": {
        "hdd18": 280.0,
        "cdd26": 580.0,
        "solar": {"south": 960.0, "east": 790.0, "west": 810.0, "north": 470.0},
    },
    "mild": {
        "hdd18": 1150.0,
        "cdd26": 25.0,
        "solar": {"south": 1240.0, "east": 890.0, "west": 890.0, "north": 460.0},
    },
}


def _utm_epsg_from_lonlat(lon: float, lat: float) -> str:
    zone = int((lon + 180.0) / 6.0) + 1
    epsg = (32600 if lat >= 0 else 32700) + zone
    return f"EPSG:{epsg}"


def _run_qgis_process(
    qgis_bat: Path,
    algorithm: str,
    params: dict[str, str],
    timeout_sec: int,
) -> tuple[bool, str]:
    """Invoke headless QGIS 4.4 qgis_process CLI."""
    if not qgis_bat.exists():
        return False, f"qgis_process not found at {qgis_bat}"

    cmd = ["cmd", "/c", str(qgis_bat), "run", algorithm, "--distance_units=meters", "--area_units=m2"]
    for k, v in params.items():
        cmd.append(f"--{k}={v}")

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout_sec,
    )
    ok = proc.returncode == 0
    combined = (proc.stdout + "\n" + proc.stderr).strip()
    return ok, combined


def _azimuth_to_orientation(dx: float, dy: float) -> Orientation:
    """Bearing from target center to neighbor (dx=East, dy=North)."""
    ang = (math.degrees(math.atan2(dx, dy)) + 360.0) % 360.0
    if ang >= 315.0 or ang < 45.0:
        return "north"
    if 45.0 <= ang < 135.0:
        return "east"
    if 135.0 <= ang < 225.0:
        return "south"
    return "west"


def analyze_site_with_qgis(
    buildings_geojson: Path,
    work_dir: Path,
    config: AppConfig,
    parcel_geojson: Path | None = None,
    city: str = "Xi'an",
    climate_zone: ClimateZone = "cold",
    min_setback_m: float = 6.0,
    target_height_override_m: float | None = None,
) -> SiteContextResult:
    """Run QGIS 4.4 spatial preprocessing (fixgeometries + reprojectlayer) and compute facade obstruction."""
    work_dir.mkdir(parents=True, exist_ok=True)
    gdf_raw = gpd.read_file(buildings_geojson)
    if gdf_raw.empty:
        raise ValueError(f"Buildings GeoJSON has no features: {buildings_geojson}")

    source_crs = str(gdf_raw.crs or "EPSG:4326")
    repairs: list[str] = []
    qgis_algos: list[str] = []

    # Step 1: Detect invalid geometries -> self-heal via QGIS native:fixgeometries
    current_layer = buildings_geojson
    invalid_count = int((~gdf_raw.is_valid).sum())
    if invalid_count > 0:
        fixed_path = work_dir / "buildings_fixed.geojson"
        ok, msg = _run_qgis_process(
            config.qgis_process_bat,
            "native:fixgeometries",
            {"INPUT": str(current_layer), "OUTPUT": str(fixed_path)},
            config.qgis_timeout_sec,
        )
        if ok and fixed_path.exists():
            current_layer = fixed_path
            qgis_algos.append("native:fixgeometries")
            repairs.append(f"Detected {invalid_count} invalid polygon(s) -> repaired via QGIS native:fixgeometries")
        else:
            gdf_raw["geometry"] = gdf_raw.geometry.buffer(0)
            gdf_raw.to_file(fixed_path, driver="GeoJSON")
            current_layer = fixed_path
            repairs.append(f"Detected {invalid_count} invalid polygon(s) -> repaired via Shapely fallback ({msg[:120]})")

    # Compute geographic centroid for UTM zone selection
    gdf_wgs = gpd.read_file(current_layer)
    if gdf_wgs.crs is None:
        gdf_wgs = gdf_wgs.set_crs("EPSG:4326")
        repairs.append("Source layer missing CRS -> assumed EPSG:4326")
    gdf_wgs4326 = gdf_wgs.to_crs("EPSG:4326")
    target_rows_wgs = gdf_wgs4326[gdf_wgs4326["role"] == "target"] if "role" in gdf_wgs4326.columns else gdf_wgs4326.iloc[[0]]
    centroid_wgs = target_rows_wgs.geometry.iloc[0].centroid
    centroid_lon, centroid_lat = float(centroid_wgs.x), float(centroid_wgs.y)
    working_crs = _utm_epsg_from_lonlat(centroid_lon, centroid_lat)

    # Step 2: Reproject geographic coordinates to metric UTM via QGIS native:reprojectlayer
    reproj_path = work_dir / "buildings_utm.geojson"
    if gdf_wgs.crs.is_geographic or str(gdf_wgs.crs) != working_crs:
        ok, msg = _run_qgis_process(
            config.qgis_process_bat,
            "native:reprojectlayer",
            {
                "INPUT": str(current_layer),
                "TARGET_CRS": working_crs,
                "OUTPUT": str(reproj_path),
            },
            config.qgis_timeout_sec,
        )
        if ok and reproj_path.exists():
            current_layer = reproj_path
            qgis_algos.append("native:reprojectlayer")
            repairs.append(f"Source CRS {source_crs} is geographic/non-metric -> reprojected to {working_crs} via QGIS")
        else:
            gdf_wgs.to_crs(working_crs).to_file(reproj_path, driver="GeoJSON")
            current_layer = reproj_path
            repairs.append(f"Reprojected {source_crs} -> {working_crs} via pyproj fallback ({msg[:120]})")

    gdf_utm = gpd.read_file(current_layer)
    if "role" in gdf_utm.columns and (gdf_utm["role"] == "target").any():
        target_row = gdf_utm[gdf_utm["role"] == "target"].iloc[0]
        neighbors = gdf_utm[gdf_utm["role"] != "target"]
    else:
        target_row = gdf_utm.iloc[0]
        neighbors = gdf_utm.iloc[1:]

    target_geom = target_row.geometry
    target_area = float(target_geom.area)
    target_h = float(target_height_override_m or target_row.get("height_m", 18.0))
    target_mid_h = target_h * 0.45  # Reference facade mid-height for shading angle
    tcx, tcy = float(target_geom.centroid.x), float(target_geom.centroid.y)

    # Step 3: Parcel setback check (also reprojected with QGIS if provided)
    min_parcel_setback: float | None = None
    setback_ok = True
    if parcel_geojson and parcel_geojson.exists():
        parcel_utm_path = work_dir / "parcel_utm.geojson"
        ok, _ = _run_qgis_process(
            config.qgis_process_bat,
            "native:reprojectlayer",
            {
                "INPUT": str(parcel_geojson),
                "TARGET_CRS": working_crs,
                "OUTPUT": str(parcel_utm_path),
            },
            config.qgis_timeout_sec,
        )
        if ok and parcel_utm_path.exists():
            qgis_algos.append("native:reprojectlayer(parcel)")
            parcel_gdf = gpd.read_file(parcel_utm_path)
        else:
            parcel_gdf = gpd.read_file(parcel_geojson).to_crs(working_crs)
        parcel_boundary = parcel_gdf.geometry.iloc[0].boundary
        min_parcel_setback = round(float(target_geom.distance(parcel_boundary)), 2)
        setback_ok = min_parcel_setback >= min_setback_m

    # Step 4: Directional solar obstruction angles per facade
    minx, miny, maxx, maxy = target_geom.bounds
    facade_midpoints: dict[Orientation, Point] = {
        "south": Point((minx + maxx) / 2.0, miny),
        "north": Point((minx + maxx) / 2.0, maxy),
        "east": Point(maxx, (miny + maxy) / 2.0),
        "west": Point(minx, (miny + maxy) / 2.0),
    }

    obs_angles: dict[Orientation, list[tuple[float, float, str]]] = {
        "north": [],
        "east": [],
        "south": [],
        "west": [],
    }

    for _, nrow in neighbors.iterrows():
        ngeom = nrow.geometry
        if ngeom is None or ngeom.is_empty:
            continue
        nh = float(nrow.get("height_m", 15.0))
        nid = str(nrow.get("id", nrow.get("name", "NEIGHBOR")))
        ncx, ncy = float(ngeom.centroid.x), float(ngeom.centroid.y)
        orient = _azimuth_to_orientation(ncx - tcx, ncy - tcy)

        # Horizontal clear distance from the facade midpoint (or target footprint) to neighbor
        dist = max(1.0, float(facade_midpoints[orient].distance(ngeom)))
        dh = max(0.0, nh - target_mid_h)
        angle_deg = math.degrees(math.atan2(dh, dist))
        obs_angles[orient].append((angle_deg, dist, nid))

    facade_obstructions: dict[Orientation, FacadeObstruction] = {}
    for o in ("north", "east", "south", "west"):
        items = obs_angles[o]
        if items:
            max_item = max(items, key=lambda x: x[0])
            max_ang = round(max_item[0], 2)
            mean_ang = round(sum(x[0] for x in items) / len(items), 2)
            nearest_dist = round(min(x[1] for x in items), 2)
            blocking_id = max_item[2]
        else:
            max_ang = 0.0
            mean_ang = 0.0
            nearest_dist = None
            blocking_id = None

        # Effective solar sky-view reduction factor based on obstruction altitude angle
        # Weighted blend of max & mean obstruction angle, bounded in [0.45, 1.0]
        eff_ang = 0.65 * max_ang + 0.35 * mean_ang
        solar_factor = round(max(0.45, min(1.0, 1.0 - 0.55 * (eff_ang / 65.0) ** 1.15)), 4)

        facade_obstructions[o] = FacadeObstruction(
            orientation=o,
            max_obstruction_angle_deg=max_ang,
            mean_obstruction_angle_deg=mean_ang,
            solar_reduction_factor=solar_factor,
            nearest_neighbor_dist_m=nearest_dist,
            blocking_building_id=blocking_id,
        )

    climate_data = CLIMATE_PRESETS[climate_zone]
    return SiteContextResult(
        city=city,
        climate_zone=climate_zone,
        source_crs=source_crs,
        working_crs=working_crs,
        centroid_lon=round(centroid_lon, 6),
        centroid_lat=round(centroid_lat, 6),
        target_footprint_area_m2=round(target_area, 2),
        min_parcel_setback_m=min_parcel_setback,
        setback_compliant=setback_ok,
        neighbor_count=int(len(neighbors)),
        facade_obstructions=facade_obstructions,
        hdd18=climate_data["hdd18"],
        cdd26=climate_data["cdd26"],
        annual_solar_kwh_m2=climate_data["solar"],
        qgis_algorithms_used=qgis_algos,
        repairs_applied=repairs,
        exported_geojson_path=str(current_layer),
    )
