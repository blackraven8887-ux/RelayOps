"""HTTP API for local RelayOps scenario previews."""

from dataclasses import asdict
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from relayops_api.scenarios import (
    Preview,
    UnknownScenarioError,
    list_scenarios,
    resolve_preview,
)
from relayops_api.storage import (
    DuplicateAccountError,
    ExperimentRecord,
    LocalAccount,
    ReplayMismatchError,
    authenticate_local_account,
    create_local_account,
    create_experiment,
    get_experiment,
    list_experiments,
    replay_experiment,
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


class LocalAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=12, max_length=128)
    name: str | None = Field(default=None, max_length=80)


class LocalAccountResponse(BaseModel):
    id: str
    email: EmailStr
    name: str


class SimulationEventResponse(BaseModel):
    sequence: int
    event_type: str
    component_id: str | None
    detail: str


class ScorecardResponse(BaseModel):
    status: Literal["not_scored"]
    score: float | None
    reason: str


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
    event_trace: list[SimulationEventResponse]
    fingerprint: str
    scorecard: ScorecardResponse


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
    replay_of: str | None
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
        replay_of=record.replay_of,
        preview=_preview_response(record.preview),
    )


def _local_account_response(account: LocalAccount) -> LocalAccountResponse:
    return LocalAccountResponse(id=account.id, email=account.email, name=account.name)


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


@app.post(
    "/api/v1/auth/register",
    response_model=LocalAccountResponse,
    status_code=201,
)
def register_local_account(request: LocalAccountRequest) -> LocalAccountResponse:
    try:
        account = create_local_account(
            str(request.email),
            request.password,
            request.name,
        )
    except DuplicateAccountError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _local_account_response(account)


@app.post("/api/v1/auth/login", response_model=LocalAccountResponse)
def login_local_account(request: LocalAccountRequest) -> LocalAccountResponse:
    account = authenticate_local_account(str(request.email), request.password)
    if account is None:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return _local_account_response(account)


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


@app.post(
    "/api/v1/experiments/{experiment_id}/replay",
    response_model=ExperimentResponse,
    status_code=201,
)
def replay_experiment_run(experiment_id: str) -> ExperimentResponse:
    try:
        record = replay_experiment(experiment_id)
    except UnknownScenarioError as error:
        raise HTTPException(
            status_code=409,
            detail="The saved scenario is no longer available for replay.",
        ) from error
    except ReplayMismatchError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error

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
