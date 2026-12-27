"""Deterministic, side-effect-free scenario preview logic."""

from dataclasses import dataclass, field
import hashlib
import json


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
class SimulationEvent:
    sequence: int
    event_type: str
    component_id: str | None
    detail: str


@dataclass(frozen=True)
class Scorecard:
    status: str
    score: float | None
    reason: str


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
    event_trace: tuple[SimulationEvent, ...] = ()
    fingerprint: str = ""
    scorecard: Scorecard = field(
        default_factory=lambda: Scorecard(
            status="not_scored",
            score=None,
            reason="No AI agent executed actions, so benchmark performance cannot be measured.",
        )
    )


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

_DATABASE_CONNECTION_FAILURE = Scenario(
    id="database-connection-failure",
    name="Database connection exhaustion",
    description="Model database connection exhaustion and its dependent services.",
    target_component="primary-database",
    risk_level="high",
    components=_API_CRASH.components,
    dependencies=_API_CRASH.dependencies,
)

_DEPLOYMENT_ROLLOUT_FAILURE = Scenario(
    id="deployment-rollout-failure",
    name="Failed API deployment",
    description="Model an unsuccessful API rollout and its dependent services.",
    target_component="public-api",
    risk_level="high",
    components=_API_CRASH.components,
    dependencies=_API_CRASH.dependencies,
)

_SCENARIOS = {
    scenario.id: scenario
    for scenario in (
        _API_CRASH,
        _DATABASE_CONNECTION_FAILURE,
        _DEPLOYMENT_ROLLOUT_FAILURE,
    )
}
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
    impacted_components = tuple(sorted(impacted))
    impact_order = _impact_order(target, dependents)
    event_trace = (
        SimulationEvent(
            sequence=1,
            event_type="scenario_loaded",
            component_id=None,
            detail=f"Loaded the checked-in {scenario.id} fixture; no external state was read.",
        ),
        SimulationEvent(
            sequence=2,
            event_type="failure_modeled",
            component_id=target,
            detail="Marked the fixture target unavailable for this preview only.",
        ),
        *(
            SimulationEvent(
                sequence=sequence,
                event_type="impact_propagated",
                component_id=component_id,
                detail="The checked-in dependency graph identifies this component as potentially affected.",
            )
            for sequence, component_id in enumerate(impact_order, start=3)
        ),
        SimulationEvent(
            sequence=len(impacted_components) + 2,
            event_type="preview_completed",
            component_id=None,
            detail="Calculated the modeled impact and critical path; no action was executed.",
        ),
    )
    fingerprint_payload = {
        "scenario": {
            "id": scenario.id,
            "name": scenario.name,
            "description": scenario.description,
            "version": SCENARIO_VERSION,
            "target_component": scenario.target_component,
            "risk_level": scenario.risk_level,
            "components": [
                {"id": component.id, "label": component.label, "kind": component.kind}
                for component in scenario.components
            ],
            "dependencies": scenario.dependencies,
        },
        "result": {
            "impacted_components": impacted_components,
            "critical_path": critical_path,
            "event_trace": [
                {
                    "sequence": event.sequence,
                    "event_type": event.event_type,
                    "component_id": event.component_id,
                    "detail": event.detail,
                }
                for event in event_trace
            ],
        },
    }
    fingerprint = hashlib.sha256(
        json.dumps(fingerprint_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return Preview(
        scenario_id=scenario.id,
        scenario_name=scenario.name,
        scenario_version=SCENARIO_VERSION,
        status="preview",
        target_component=target,
        risk_level=scenario.risk_level,
        impacted_components=impacted_components,
        critical_path=critical_path,
        executed_actions=(),
        message="Modeled scenario only. No action was executed and no infrastructure was contacted.",
        event_trace=event_trace,
        fingerprint=fingerprint,
        scorecard=Scorecard(
            status="not_scored",
            score=None,
            reason="No AI agent executed actions, so benchmark performance cannot be measured.",
        ),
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


def _impact_order(target: str, dependents: dict[str, list[str]]) -> tuple[str, ...]:
    """Return a deterministic breadth-first order from a failed node to dependents."""
    order: list[str] = []
    visited = {target}
    pending = [target]
    while pending:
        component_id = pending.pop(0)
        for dependent_id in dependents.get(component_id, []):
            if dependent_id in visited:
                continue
            visited.add(dependent_id)
            order.append(dependent_id)
            pending.append(dependent_id)
    return tuple(order)
