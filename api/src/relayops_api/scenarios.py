"""Deterministic, side-effect-free scenario preview logic."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Component:
    id: str
    label: str
    kind: str


@dataclass(frozen=True)
class Scenario:
    id: str
    name: str
    description: str
    target_component: str
    risk_level: str
    components: tuple[Component, ...]
    dependencies: tuple[tuple[str, str], ...]


@dataclass(frozen=True)
class Preview:
    scenario_id: str
    scenario_name: str
    scenario_version: str
    status: str
    target_component: str
    risk_level: str
    impacted_components: tuple[str, ...]
    critical_path: tuple[str, ...]
    executed_actions: tuple[str, ...]
    message: str


class UnknownScenarioError(ValueError):
    """Raised when a preview is requested for a scenario not implemented here."""


_API_CRASH = Scenario(
    id="api-service-crash",
    name="Public API service crash",
    description="Model the loss of the public API and its dependent services.",
    target_component="public-api",
    risk_level="high",
    components=(
        Component("customer-dashboard", "Customer dashboard", "application"),
        Component("edge-gateway", "Edge gateway", "gateway"),
        Component("public-api", "Public API", "service"),
        Component("async-worker", "Async worker", "worker"),
        Component("primary-database", "Primary database", "database"),
    ),
    dependencies=(
        ("customer-dashboard", "edge-gateway"),
        ("edge-gateway", "public-api"),
        ("public-api", "primary-database"),
        ("async-worker", "public-api"),
    ),
)

_SCENARIOS = {_API_CRASH.id: _API_CRASH}
SCENARIO_VERSION = "1.0.0"


def list_scenarios() -> tuple[Scenario, ...]:
    """Return the implemented scenarios in a stable order."""
    return tuple(_SCENARIOS[key] for key in sorted(_SCENARIOS))


def resolve_preview(scenario_id: str) -> Preview:
    """Resolve a synthetic failure through the scenario's dependency graph."""
    scenario = _SCENARIOS.get(scenario_id)
    if scenario is None:
        raise UnknownScenarioError(scenario_id)

    dependents: dict[str, list[str]] = {}
    for component_id, dependency_id in scenario.dependencies:
        dependents.setdefault(dependency_id, []).append(component_id)
    for component_ids in dependents.values():
        component_ids.sort()

    target = scenario.target_component
    paths = _dependent_paths(target, dependents)
    impacted = {component_id for path in paths for component_id in path}
    critical_path = min(paths, key=lambda path: (-len(path), path))

    return Preview(
        scenario_id=scenario.id,
        scenario_name=scenario.name,
        scenario_version=SCENARIO_VERSION,
        status="preview",
        target_component=target,
        risk_level=scenario.risk_level,
        impacted_components=tuple(sorted(impacted)),
        critical_path=critical_path,
        executed_actions=(),
        message="Modeled scenario only. No action was executed and no infrastructure was contacted.",
    )


def _dependent_paths(
    target: str, dependents: dict[str, list[str]]
) -> tuple[tuple[str, ...], ...]:
    """Return every leaf-to-target path through reverse dependency edges."""
    paths: list[tuple[str, ...]] = []

    def walk(component_id: str, path_from_target: tuple[str, ...]) -> None:
        children = dependents.get(component_id, [])
        if not children:
            paths.append(tuple(reversed(path_from_target)))
            return
        for child in children:
            if child not in path_from_target:
                walk(child, (*path_from_target, child))

    walk(target, (target,))
    return tuple(sorted(paths))
