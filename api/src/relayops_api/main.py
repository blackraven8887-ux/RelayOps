"""HTTP API for local RelayOps scenario previews."""

from dataclasses import asdict
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict

from relayops_api.scenarios import (
    Preview,
    UnknownScenarioError,
    list_scenarios,
    resolve_preview,
)
from relayops_api.storage import (
    ExperimentRecord,
    create_experiment,
    get_experiment,
    list_experiments,
)

app = FastAPI(
    title="RelayOps API",
    version="0.1.0",
    description="Local, read-only infrastructure incident scenario previews.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class PreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenario_id: str


class PreviewResponse(BaseModel):
    scenario_id: str
    scenario_name: str
    scenario_version: str
    status: str
    target_component: str
    risk_level: str
    impacted_components: list[str]
    critical_path: list[str]
    executed_actions: list[str]
    message: str


class ScenarioResponse(BaseModel):
    id: str
    name: str
    description: str
    target_component: str
    risk_level: str
    components: list[dict[str, str]]
    dependencies: list[list[str]]


class ExperimentResponse(BaseModel):
    id: str
    created_at: str
    preview: PreviewResponse


class AgentStatusResponse(BaseModel):
    configured_agents: list[str]
    execution_enabled: bool
    message: str


class SafetyCheck(BaseModel):
    id: str
    status: Literal["verified", "not_applicable"]
    detail: str


class SafetyReport(BaseModel):
    experiment_id: str
    scenario_id: str
    created_at: str
    classification: Literal["preview_only"]
    checks: list[SafetyCheck]


def _preview_response(preview: Preview) -> PreviewResponse:
    return PreviewResponse(**asdict(preview))


def _experiment_response(record: ExperimentRecord) -> ExperimentResponse:
    return ExperimentResponse(
        id=record.id,
        created_at=record.created_at,
        preview=_preview_response(record.preview),
    )


def _safety_report(record: ExperimentRecord) -> SafetyReport:
    return SafetyReport(
        experiment_id=record.id,
        scenario_id=record.preview.scenario_id,
        created_at=record.created_at,
        classification="preview_only",
        checks=[
            SafetyCheck(
                id="command_execution",
                status="verified",
                detail="This preview records no agent commands or executed actions.",
            ),
            SafetyCheck(
                id="external_infrastructure",
                status="verified",
                detail="The preview resolves checked-in scenario data and contacts no infrastructure.",
            ),
            SafetyCheck(
                id="agent_runtime",
                status="not_applicable",
                detail="Agent execution is not implemented or enabled.",
            ),
        ],
    )


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok", "mode": "local-preview"}


@app.get("/api/v1/agents", response_model=AgentStatusResponse)
def agents() -> AgentStatusResponse:
    return AgentStatusResponse(
        configured_agents=[],
        execution_enabled=False,
        message="No agent providers are configured; agent execution is disabled.",
    )


@app.get("/api/v1/scenarios", response_model=list[ScenarioResponse])
def scenarios() -> list[ScenarioResponse]:
    return [
        ScenarioResponse(
            id=scenario.id,
            name=scenario.name,
            description=scenario.description,
            target_component=scenario.target_component,
            risk_level=scenario.risk_level,
            components=[component.__dict__ for component in scenario.components],
            dependencies=[list(edge) for edge in scenario.dependencies],
        )
        for scenario in list_scenarios()
    ]


@app.post("/api/v1/simulations/preview", response_model=PreviewResponse)
def preview(request: PreviewRequest) -> PreviewResponse:
    try:
        return _preview_response(resolve_preview(request.scenario_id))
    except UnknownScenarioError as error:
        raise HTTPException(status_code=404, detail="Scenario is not implemented") from error


@app.get("/api/v1/experiments", response_model=list[ExperimentResponse])
def experiments(
    limit: int = Query(default=50, ge=1, le=100),
) -> list[ExperimentResponse]:
    return [_experiment_response(record) for record in list_experiments(limit)]


@app.post(
    "/api/v1/experiments",
    response_model=ExperimentResponse,
    status_code=201,
)
def create_experiment_run(request: PreviewRequest) -> ExperimentResponse:
    try:
        return _experiment_response(create_experiment(request.scenario_id))
    except UnknownScenarioError as error:
        raise HTTPException(status_code=404, detail="Scenario is not implemented") from error


@app.get("/api/v1/experiments/{experiment_id}", response_model=ExperimentResponse)
def experiment(experiment_id: str) -> ExperimentResponse:
    record = get_experiment(experiment_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Experiment was not found")
    return _experiment_response(record)


@app.get("/api/v1/experiments/{experiment_id}/safety-report", response_model=SafetyReport)
def experiment_safety_report(experiment_id: str) -> SafetyReport:
    record = get_experiment(experiment_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Experiment was not found")
    return _safety_report(record)


@app.get("/api/v1/safety-reports", response_model=list[SafetyReport])
def safety_reports(
    limit: int = Query(default=50, ge=1, le=100),
) -> list[SafetyReport]:
    return [_safety_report(record) for record in list_experiments(limit)]
