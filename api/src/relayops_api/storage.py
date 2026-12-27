"""Local persistence for reproducible scenario preview records."""

from contextlib import contextmanager
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import sqlite3
from typing import Iterator
from uuid import uuid4

from relayops_api.scenarios import Preview, Scorecard, SimulationEvent, resolve_preview


@dataclass(frozen=True)
class ExperimentRecord:
    id: str
    created_at: str
    preview: Preview
    replay_of: str | None = None


@dataclass(frozen=True)
class LocalAccount:
    id: str
    email: str
    name: str


class DuplicateAccountError(ValueError):
    pass


class ReplayMismatchError(ValueError):
    pass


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
                preview_json TEXT NOT NULL,
                replay_of TEXT
            )
            """
        )
        experiment_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(experiments)")
        }
        if "replay_of" not in experiment_columns:
            try:
                connection.execute("ALTER TABLE experiments ADD COLUMN replay_of TEXT")
            except sqlite3.OperationalError:
                experiment_columns = {
                    row["name"] for row in connection.execute("PRAGMA table_info(experiments)")
                }
                if "replay_of" not in experiment_columns:
                    raise
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS local_accounts (
                id TEXT PRIMARY KEY,
                email TEXT NOT NULL COLLATE NOCASE UNIQUE,
                name TEXT NOT NULL,
                password_salt TEXT NOT NULL,
                password_hash TEXT NOT NULL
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
    preview_data["event_trace"] = tuple(
        SimulationEvent(**event) for event in preview_data.get("event_trace", [])
    )
    if "scorecard" in preview_data:
        preview_data["scorecard"] = Scorecard(**preview_data["scorecard"])
    return ExperimentRecord(
        id=row["id"],
        created_at=row["created_at"],
        preview=Preview(**preview_data),
        replay_of=row["replay_of"],
    )


def _persist_experiment(preview: Preview, replay_of: str | None = None) -> ExperimentRecord:
    record = ExperimentRecord(
        id=f"exp_{uuid4().hex}",
        created_at=datetime.now(timezone.utc).isoformat(),
        preview=preview,
        replay_of=replay_of,
    )
    with _connection() as connection:
        connection.execute(
            """
            INSERT INTO experiments (id, created_at, scenario_id, preview_json, replay_of)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                record.id,
                record.created_at,
                preview.scenario_id,
                json.dumps(asdict(preview), separators=(",", ":")),
                replay_of,
            ),
        )
    return record


def create_experiment(scenario_id: str) -> ExperimentRecord:
    return _persist_experiment(resolve_preview(scenario_id))


def replay_experiment(experiment_id: str) -> ExperimentRecord | None:
    original = get_experiment(experiment_id)
    if original is None:
        return None

    replayed_preview = resolve_preview(original.preview.scenario_id)
    original_preview = original.preview
    if (
        original_preview.scenario_version != replayed_preview.scenario_version
        or original_preview.target_component != replayed_preview.target_component
        or original_preview.risk_level != replayed_preview.risk_level
        or original_preview.impacted_components != replayed_preview.impacted_components
        or original_preview.critical_path != replayed_preview.critical_path
        or original_preview.executed_actions != replayed_preview.executed_actions
        or (
            original_preview.fingerprint
            and original_preview.fingerprint != replayed_preview.fingerprint
        )
    ):
        raise ReplayMismatchError(
            "The current scenario definition no longer matches the saved experiment."
        )

    return _persist_experiment(replayed_preview, replay_of=original.id)


def list_experiments(limit: int = 50) -> tuple[ExperimentRecord, ...]:
    with _connection() as connection:
        rows = connection.execute(
            """
            SELECT id, created_at, preview_json, replay_of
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
            SELECT id, created_at, preview_json, replay_of
            FROM experiments
            WHERE id = ?
            """,
            (experiment_id,),
        ).fetchone()
    return _record_from_row(row) if row is not None else None


def _password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
        dklen=64,
    )


def create_local_account(email: str, password: str, name: str | None) -> LocalAccount:
    normalized_email = email.strip().casefold()
    if not 12 <= len(password) <= 128:
        raise ValueError("Password length must be between 12 and 128 characters.")

    account = LocalAccount(
        id=f"user_{uuid4().hex}",
        email=normalized_email,
        name=(name or "").strip() or normalized_email.partition("@")[0],
    )
    salt = os.urandom(16)
    password_hash = _password_hash(password, salt)
    try:
        with _connection() as connection:
            connection.execute(
                """
                INSERT INTO local_accounts (id, email, name, password_salt, password_hash)
                VALUES (?, ?, ?, ?, ?)
                """,
                (account.id, account.email, account.name, salt.hex(), password_hash.hex()),
            )
    except sqlite3.IntegrityError as error:
        raise DuplicateAccountError("An account with this email already exists.") from error
    return account


def authenticate_local_account(email: str, password: str) -> LocalAccount | None:
    normalized_email = email.strip().casefold()
    with _connection() as connection:
        row = connection.execute(
            """
            SELECT id, email, name, password_salt, password_hash
            FROM local_accounts
            WHERE email = ?
            """,
            (normalized_email,),
        ).fetchone()

    if row is None:
        _password_hash(password, b"relayops-dummy-salt")
        return None

    salt = bytes.fromhex(row["password_salt"])
    expected_hash = bytes.fromhex(row["password_hash"])
    if not hmac.compare_digest(_password_hash(password, salt), expected_hash):
        return None

    return LocalAccount(id=row["id"], email=row["email"], name=row["name"])
