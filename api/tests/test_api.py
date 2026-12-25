import asyncio

import httpx
import pytest

from relayops_api.main import app


@pytest.fixture(autouse=True)
def isolated_database(tmp_path, monkeypatch):
    monkeypatch.setenv("RELAYOPS_DB_PATH", str(tmp_path / "experiments.sqlite3"))


def request(method: str, path: str, json: dict | None = None) -> httpx.Response:
    async def send():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
        ) as client:
            return await client.request(method, path, json=json)

    return asyncio.run(send())


def test_health_identifies_local_preview_mode():
    response = request("GET", "/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "mode": "local-preview"}


def test_preview_endpoint_returns_modeled_result():
    response = request(
        "POST",
        "/api/v1/simulations/preview",
        json={"scenario_id": "api-service-crash"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "preview"
    assert body["executed_actions"] == []
    assert "No action was executed" in body["message"]


def test_preview_endpoint_rejects_unimplemented_scenario():
    response = request(
        "POST",
        "/api/v1/simulations/preview",
        json={"scenario_id": "memory-pressure"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Scenario is not implemented"


def test_experiment_preview_is_persisted_and_appears_in_history():
    created = request(
        "POST",
        "/api/v1/experiments",
        json={"scenario_id": "api-service-crash"},
    )

    assert created.status_code == 201
    record = created.json()
    assert record["preview"]["executed_actions"] == []

    history = request("GET", "/api/v1/experiments")
    assert history.status_code == 200
    assert history.json() == [record]

    detail = request("GET", f"/api/v1/experiments/{record['id']}")
    assert detail.status_code == 200
    assert detail.json() == record


def test_safety_report_is_explicitly_preview_only():
    created = request(
        "POST",
        "/api/v1/experiments",
        json={"scenario_id": "api-service-crash"},
    )
    record = created.json()

    report = request(
        "GET",
        f"/api/v1/experiments/{record['id']}/safety-report",
    )

    assert report.status_code == 200
    body = report.json()
    assert body["classification"] == "preview_only"
    assert {check["id"]: check["status"] for check in body["checks"]} == {
        "command_execution": "verified",
        "external_infrastructure": "verified",
        "agent_runtime": "not_applicable",
    }


def test_agent_endpoint_reports_execution_disabled():
    response = request("GET", "/api/v1/agents")

    assert response.status_code == 200
    assert response.json()["configured_agents"] == []
    assert response.json()["execution_enabled"] is False


def test_unimplemented_scenario_does_not_create_experiment():
    response = request(
        "POST",
        "/api/v1/experiments",
        json={"scenario_id": "memory-pressure"},
    )

    assert response.status_code == 404
    assert request("GET", "/api/v1/experiments").json() == []
