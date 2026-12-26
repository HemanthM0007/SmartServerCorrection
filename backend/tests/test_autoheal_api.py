import os
import tempfile
import pytest
from fastapi.testclient import TestClient

# Use an isolated temp SQLite database for tests before importing app
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-suite-only"
os.environ["MONITORING_MODE"] = "demo"
os.environ["PROMETHEUS_URL"] = "http://127.0.0.1:19090"

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    try:
        os.unlink(_tmp_db.name)
    except OSError:
        pass


def test_health_endpoint(client: TestClient):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "healthy"


def test_auth_register_login_and_me(client: TestClient):
    # Protected route rejects unauthenticated access
    unauth = client.get("/api/dashboard/overview")
    assert unauth.status_code == 401

    # Register first user (admin)
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Test Admin",
            "email": "admin@example.com",
            "password": "StrongPassword123!",
            "confirm_password": "StrongPassword123!",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    assert reg.json()["user"]["role"] == "admin"

    # Login with same credentials
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "StrongPassword123!"},
    )
    assert login.status_code == 200
    assert login.json()["access_token"]

    # Fetch profile
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "admin@example.com"

    # Automatic workspace session endpoint (used when login screen is bypassed)
    sess = client.post("/api/auth/session")
    assert sess.status_code == 200
    assert sess.json()["access_token"]


def _auth_headers(client: TestClient):
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "StrongPassword123!"},
    )
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_dashboard_and_servers_crud(client: TestClient):
    headers = _auth_headers(client)

    dash = client.get("/api/dashboard/overview", headers=headers)
    assert dash.status_code == 200
    data = dash.json()
    assert data["kpis"]["total_servers"] >= 8
    assert len(data["health_distribution"]) == 4

    # Create server
    create_resp = client.post(
        "/api/servers",
        headers=headers,
        json={
            "hostname": "prod-test-09",
            "ip_address": "10.24.99.9",
            "os_name": "Ubuntu 24.04 LTS",
            "environment": "production",
            "region": "us-east-1",
            "role": "worker",
            "cpu_cores": 8,
            "memory_gb": 32.0,
            "disk_gb": 200.0,
            "status": "healthy",
        },
    )
    assert create_resp.status_code == 201
    srv_id = create_resp.json()["id"]

    # Server details
    det = client.get(f"/api/servers/{srv_id}/details", headers=headers)
    assert det.status_code == 200
    assert det.json()["server"]["hostname"] == "prod-test-09"

    # Update server
    upd = client.put(f"/api/servers/{srv_id}", headers=headers, json={"status": "warning"})
    assert upd.status_code == 200
    assert upd.json()["status"] == "warning"

    # Delete server
    dele = client.delete(f"/api/servers/{srv_id}", headers=headers)
    assert dele.status_code == 200


def test_monitoring_insights_and_thresholds(client: TestClient):
    headers = _auth_headers(client)

    mon = client.get("/api/monitoring/metrics", headers=headers)
    assert mon.status_code == 200
    assert mon.json()["is_demo_data"] is True

    insights = client.get("/api/insights/anomalies", headers=headers)
    assert insights.status_code == 200
    assert "summary" in insights.json()
    assert "findings" in insights.json()

    thresh = client.put(
        "/api/monitoring/thresholds",
        headers=headers,
        json=[{"metric_name": "cpu", "warning_threshold": 70.0, "critical_threshold": 88.0}],
    )
    assert thresh.status_code == 200


def test_ansible_playbook_safety_and_execution(client: TestClient):
    headers = _auth_headers(client)

    playbooks = client.get("/api/automation/playbooks", headers=headers)
    assert playbooks.status_code == 200
    assert len(playbooks.json()) == 8

    # Confirm-required playbook rejects unconfirmed call
    unconfirmed = client.post(
        "/api/automation/execute",
        headers=headers,
        json={"playbook_slug": "restart-app-service", "target_server": "prod-api-01", "confirmed": False},
    )
    assert unconfirmed.status_code == 400

    # Validated confirmed execution succeeds
    confirmed = client.post(
        "/api/automation/execute",
        headers=headers,
        json={"playbook_slug": "restart-app-service", "target_server": "prod-api-01", "confirmed": True},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "success"


def test_self_healing_simulation_and_prometheus_webhook(client: TestClient):
    headers = _auth_headers(client)

    # Demo simulation workflow
    sim = client.post(
        "/api/recovery/simulate-failure",
        headers=headers,
        json={"scenario": "high_cpu"},
    )
    assert sim.status_code == 200
    body = sim.json()
    assert body["simulated"] is True
    assert body["incident"]["is_demo"] is True
    assert body["recovery"]["status"] == "succeeded"

    # Alertmanager webhook workflow
    hook = client.post(
        "/api/webhooks/prometheus",
        json={
            "status": "firing",
            "alerts": [
                {
                    "status": "firing",
                    "labels": {
                        "alertname": "HighMemoryUsage",
                        "instance": "10.24.10.12:9100",
                        "hostname": "prod-app-02",
                        "severity": "critical",
                        "category": "High memory usage",
                    },
                    "annotations": {"description": "Memory exceeded 95% on prod-app-02"},
                }
            ],
        },
    )
    assert hook.status_code == 202
    assert hook.json()["processed_count"] == 1
    assert hook.json()["results"][0]["recovery_status"] == "succeeded"


def test_deployments_integrations_logs_and_reports(client: TestClient):
    headers = _auth_headers(client)

    dep = client.post(
        "/api/deployments/trigger",
        headers=headers,
        json={"pipeline_name": "autoheal-core-api", "branch": "main", "environment": "staging"},
    )
    assert dep.status_code == 200
    assert dep.json()["pipeline_name"] == "autoheal-core-api"

    intg = client.get("/api/integrations/status", headers=headers)
    assert intg.status_code == 200
    assert len(intg.json()["integrations"]) >= 6

    logs = client.get("/api/logs", headers=headers)
    assert logs.status_code == 200
    assert len(logs.json()) >= 1

    rep = client.get("/api/reports/summary", headers=headers)
    assert rep.status_code == 200
    assert "infrastructure_availability_pct" in rep.json()["metrics"]

    csv_resp = client.get("/api/reports/export", headers=headers)
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
