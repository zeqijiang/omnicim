from __future__ import annotations

from fastapi.testclient import TestClient
from cimopt.api.server import app


def test_api_endpoints_against_existing_run() -> None:
    client = TestClient(app)

    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    body = r_health.json()
    assert body["status"] == "ok"
    assert body["qgis_available"] is True
    assert body["matlab_available"] is True

    r_runs = client.get("/api/runs")
    assert r_runs.status_code == 200
    runs = r_runs.json()["runs"]
    assert len(runs) >= 1
    run_id = runs[0]["run_id"]

    r_detail = client.get(f"/api/runs/{run_id}")
    assert r_detail.status_code == 200
    detail = r_detail.json()
    assert detail["result"]["grounded_check"]["passed"] is True
    assert detail["site_geometry_utm"]["buildings"] is not None

    # Dynamically export Revit patch for a specific Pareto solution
    sol_id = detail["result"]["optimization"]["pareto_front"][0]["solution_id"]
    r_patch = client.get(f"/api/runs/{run_id}/revit-patch?solution_id={sol_id}")
    assert r_patch.status_code == 200
    patch_json = r_patch.json()
    assert patch_json["recommended_solution_id"] == sol_id
    assert len(patch_json["patches"]) > 0

    r_plot = client.get(f"/api/runs/{run_id}/pareto-plot")
    assert r_plot.status_code == 200
    assert r_plot.headers["content-type"] == "image/png"

    # Test IFC file upload endpoint
    r_upload = client.post(
        "/api/upload",
        files={"ifc_file": ("test_building.ifc", b"ISO-10303-21;\nEND-ISO-10303-21;", "application/octet-stream")},
    )
    assert r_upload.status_code == 200
    up_body = r_upload.json()
    assert up_body["upload_id"].startswith("up_")
    assert up_body["files"]["ifc"] == "test_building.ifc"

    # Static Web UI served at root
    r_index = client.get("/")
    assert r_index.status_code == 200
    assert "OmniCIM" in r_index.text
