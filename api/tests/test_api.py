import asyncio
import json
import sqlite3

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


def test_local_email_account_can_register_and_sign_in():
    password = "local-account-password"
    registration = request(
        "POST",
        "/api/v1/auth/register",
        json={
            "email": "BlackRaven@example.com",
            "name": "Black Raven",
            "password": password,
        },
    )

    assert registration.status_code == 201
    account = registration.json()
    assert account["email"] == "blackraven@example.com"
    assert account["name"] == "Black Raven"
    assert "password" not in account
    assert password not in registration.text

    login = request(
        "POST",
        "/api/v1/auth/login",
        json={"email": "BLACKRAVEN@example.com", "password": password},
    )

    assert login.status_code == 200
    assert login.json() == account


def test_local_email_account_rejects_duplicate_and_wrong_password():
    request(
        "POST",
        "/api/v1/auth/register",
        json={"email": "owner@example.com", "password": "local-account-password"},
    )
    duplicate = request(
        "POST",
        "/api/v1/auth/register",
        json={"email": "OWNER@example.com", "password": "another-local-password"},
    )
    wrong_password = request(
        "POST",
        "/api/v1/auth/login",
        json={"email": "owner@example.com", "password": "incorrect-password"},
    )

    assert duplicate.status_code == 409
    assert wrong_password.status_code == 401
    assert wrong_password.json()["detail"] == "Email or password is incorrect."


def test_local_email_account_requires_valid_email_and_strong_password():
    invalid_email = request(
        "POST",
        "/api/v1/auth/register",
        json={"email": "not-an-email", "password": "local-account-password"},
    )
    weak_password = request(
        "POST",
        "/api/v1/auth/register",
        json={"email": "owner@example.com", "password": "short"},
    )

    assert invalid_email.status_code == 422
    assert weak_password.status_code == 422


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
    assert body["event_trace"][0]["event_type"] == "scenario_loaded"
    assert body["scorecard"] == {
        "status": "not_scored",
        "score": None,
        "reason": "No AI agent executed actions, so benchmark performance cannot be measured.",
    }


def test_scenario_catalog_has_deterministic_failure_fixtures():
    first = request("GET", "/api/v1/scenarios").json()
    second = request("GET", "/api/v1/scenarios").json()

    assert [item["id"] for item in first] == [
        "api-service-crash",
        "database-connection-failure",
        "deployment-rollout-failure",
    ]
    assert first == second


def test_database_failure_preview_is_repeatable_and_reports_dependency_impact():
    payload = {"scenario_id": "database-connection-failure"}
    first = request("POST", "/api/v1/simulations/preview", json=payload).json()
    second = request("POST", "/api/v1/simulations/preview", json=payload).json()

    assert first["target_component"] == "primary-database"
    assert first["impacted_components"] == [
        "async-worker",
        "customer-dashboard",
        "edge-gateway",
        "primary-database",
        "public-api",
    ]
    assert first["critical_path"] == [
        "customer-dashboard",
        "edge-gateway",
        "public-api",
        "primary-database",
    ]
    assert [
        event["component_id"]
        for event in first["event_trace"]
        if event["event_type"] == "impact_propagated"
    ] == ["public-api", "async-worker", "edge-gateway", "customer-dashboard"]
    assert first["fingerprint"] == second["fingerprint"]
    assert first["event_trace"] == second["event_trace"]
    assert first["executed_actions"] == []


def test_experiment_replay_creates_a_linked_identical_record():
    original = request(
        "POST",
        "/api/v1/experiments",
        json={"scenario_id": "api-service-crash"},
    ).json()

    replay = request("POST", f"/api/v1/experiments/{original['id']}/replay")

    assert replay.status_code == 201
    replayed = replay.json()
    assert replayed["id"] != original["id"]
    assert replayed["replay_of"] == original["id"]
    assert replayed["preview"]["fingerprint"] == original["preview"]["fingerprint"]
    assert replayed["preview"]["event_trace"] == original["preview"]["event_trace"]
    assert replayed["preview"]["scorecard"]["status"] == "not_scored"


def test_replay_of_unknown_experiment_returns_not_found():
    response = request("POST", "/api/v1/experiments/exp_missing/replay")

    assert response.status_code == 404
    assert response.json()["detail"] == "Experiment was not found"


def test_replay_rejects_saved_output_that_no_longer_matches(tmp_path, monkeypatch):
    database_path = tmp_path / "replay-mismatch.sqlite3"
    monkeypatch.setenv("RELAYOPS_DB_PATH", str(database_path))
    original = request(
        "POST",
        "/api/v1/experiments",
        json={"scenario_id": "api-service-crash"},
    ).json()
    with sqlite3.connect(database_path) as connection:
        row = connection.execute(
            "SELECT preview_json FROM experiments WHERE id = ?",
            (original["id"],),
        ).fetchone()
        corrupted_preview = json.loads(row[0])
        corrupted_preview["critical_path"] = ["modified-output"]
        connection.execute(
            "UPDATE experiments SET preview_json = ? WHERE id = ?",
            (json.dumps(corrupted_preview), original["id"]),
        )

    replay = request("POST", f"/api/v1/experiments/{original['id']}/replay")

    assert replay.status_code == 409
    assert "no longer matches" in replay.json()["detail"]
    assert len(request("GET", "/api/v1/experiments").json()) == 1


def test_legacy_experiment_database_is_migrated_without_losing_preview(tmp_path, monkeypatch):
    database_path = tmp_path / "legacy.sqlite3"
    monkeypatch.setenv("RELAYOPS_DB_PATH", str(database_path))
    legacy_preview = {
        "scenario_id": "api-service-crash",
        "scenario_name": "Public API service crash",
        "scenario_version": "1.0.0",
        "status": "preview",
        "target_component": "public-api",
        "risk_level": "high",
        "impacted_components": ["customer-dashboard", "edge-gateway", "public-api"],
        "critical_path": ["customer-dashboard", "edge-gateway", "public-api"],
        "executed_actions": [],
        "message": "Modeled scenario only. No action was executed and no infrastructure was contacted.",
    }
    with sqlite3.connect(database_path) as connection:
        connection.execute(
            """
            CREATE TABLE experiments (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                scenario_id TEXT NOT NULL,
                preview_json TEXT NOT NULL
            )
            """
        )
        connection.execute(
            "INSERT INTO experiments VALUES (?, ?, ?, ?)",
            ("exp_legacy", "2026-01-01T00:00:00+00:00", "api-service-crash", json.dumps(legacy_preview)),
        )

    response = request("GET", "/api/v1/experiments/exp_legacy")

    assert response.status_code == 200
    assert response.json()["replay_of"] is None
    assert response.json()["preview"]["fingerprint"] == ""
    assert response.json()["preview"]["event_trace"] == []
    assert response.json()["preview"]["impacted_components"] == legacy_preview["impacted_components"]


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
