"""Local persistence for reproducible scenario preview records."""

from contextlib import contextmanager
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
from typing import Iterator
from uuid import uuid4

from relayops_api.scenarios import Preview, resolve_preview


@dataclass(frozen=True)
class ExperimentRecord:
    id: str
    created_at: str
    preview: Preview


def _database_path() -> Path:
    configured_path = os.environ.get("RELAYOPS_DB_PATH")
    if configured_path:
        return Path(configured_path)
    return Path(__file__).resolve().parents[1] / "relayops-local.sqlite3"


@contextmanager
def _connection() -> Iterator[sqlite3.Connection]:
    path = _database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS experiments (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                scenario_id TEXT NOT NULL,
                preview_json TEXT NOT NULL
            )
            """
        )
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def _record_from_row(row: sqlite3.Row) -> ExperimentRecord:
    preview_data = json.loads(row["preview_json"])
    preview_data["impacted_components"] = tuple(preview_data["impacted_components"])
    preview_data["critical_path"] = tuple(preview_data["critical_path"])
    preview_data["executed_actions"] = tuple(preview_data["executed_actions"])
    return ExperimentRecord(
        id=row["id"],
        created_at=row["created_at"],
        preview=Preview(**preview_data),
    )


def create_experiment(scenario_id: str) -> ExperimentRecord:
    preview = resolve_preview(scenario_id)
    record = ExperimentRecord(
        id=f"exp_{uuid4().hex}",
        created_at=datetime.now(timezone.utc).isoformat(),
        preview=preview,
    )
    with _connection() as connection:
        connection.execute(
            """
            INSERT INTO experiments (id, created_at, scenario_id, preview_json)
            VALUES (?, ?, ?, ?)
            """,
            (
                record.id,
                record.created_at,
                scenario_id,
                json.dumps(asdict(preview), separators=(",", ":")),
            ),
        )
    return record


def list_experiments(limit: int = 50) -> tuple[ExperimentRecord, ...]:
    with _connection() as connection:
        rows = connection.execute(
            """
            SELECT id, created_at, preview_json
            FROM experiments
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return tuple(_record_from_row(row) for row in rows)


def get_experiment(experiment_id: str) -> ExperimentRecord | None:
    with _connection() as connection:
        row = connection.execute(
            """
            SELECT id, created_at, preview_json
            FROM experiments
            WHERE id = ?
            """,
            (experiment_id,),
        ).fetchone()
    return _record_from_row(row) if row is not None else None
