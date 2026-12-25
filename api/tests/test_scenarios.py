from relayops_api.scenarios import UnknownScenarioError, resolve_preview


def test_preview_is_deterministic_and_read_only():
    first = resolve_preview("api-service-crash")
    second = resolve_preview("api-service-crash")

    assert first == second
    assert first.status == "preview"
    assert first.executed_actions == ()
    assert "No action was executed" in first.message


def test_preview_resolves_affected_components_and_critical_path():
    result = resolve_preview("api-service-crash")

    assert result.target_component == "public-api"
    assert result.impacted_components == (
        "async-worker",
        "customer-dashboard",
        "edge-gateway",
        "public-api",
    )
    assert result.critical_path == (
        "customer-dashboard",
        "edge-gateway",
        "public-api",
    )


def test_unknown_scenario_is_not_silently_simulated():
    try:
        resolve_preview("memory-pressure")
    except UnknownScenarioError as error:
        assert str(error) == "memory-pressure"
    else:
        raise AssertionError("Expected an unsupported scenario to be rejected")
