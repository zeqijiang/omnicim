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


def test_auth_demo_register_login_and_me() -> None:
    import uuid

    client = TestClient(app)

    # 1. Built-in demo login
    r_demo = client.post("/api/auth/demo")
    assert r_demo.status_code == 200
    demo_data = r_demo.json()
    assert demo_data["user"]["email"] == "demo@omnicim.studio"
    assert demo_data["token"]

    # 2. Verify /api/auth/me with Bearer token
    r_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {demo_data['token']}"})
    assert r_me.status_code == 200
    assert r_me.json()["user"]["email"] == "demo@omnicim.studio"

    # 3. Register + Login + Logout flow
    email = f"arch_{uuid.uuid4().hex[:6]}@studio.com"
    r_reg = client.post("/api/auth/register", json={"email": email, "password": "secret123", "name": "林工"})
    assert r_reg.status_code == 200
    assert r_reg.json()["user"]["name"] == "林工"

    r_login = client.post("/api/auth/login", json={"email": email, "password": "secret123"})
    assert r_login.status_code == 200
    tok = r_login.json()["token"]

    r_out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {tok}"})
    assert r_out.status_code == 200

    r_after = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert r_after.status_code == 401
