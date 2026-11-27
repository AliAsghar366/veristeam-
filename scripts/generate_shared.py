"""Regenerate the shared integration contract files in /shared from the running code (single source of truth).

    python scripts/generate_shared.py
"""
from __future__ import annotations

import inspect
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
OUT = ROOT / "shared"
OUT.mkdir(exist_ok=True)

from app.main import app as fastapi_app  # noqa: E402
from app.models import enums  # noqa: E402
from app.db import Base  # noqa: E402
import app.models  # noqa: E402,F401


def api_spec() -> None:
    (OUT / "api-spec.yaml").write_text(yaml.safe_dump(fastapi_app.openapi(), sort_keys=False, allow_unicode=True, width=120))
    (OUT / "openapi.json").write_text(__import__("json").dumps(fastapi_app.openapi(), indent=1))


def status_enums() -> None:
    lines = ["# Status enums", "", "Generated from `app/models/enums.py`. These values are the integration contract between backend, contracts and frontend.", ""]
    for name, cls in inspect.getmembers(enums, inspect.isclass):
        if issubclass(cls, enums.Enum) and cls is not enums.Enum:
            lines += [f"## {name}", "", ", ".join(f"`{m.value}`" for m in cls), ""]
    lines += ["## Escrow on-chain index mapping (EscrowManager.Status)", "", "| uint8 | status |", "|---|---|"]
    lines += [f"| {k} | `{v.value}` |" for k, v in enums.ESCROW_STATUS_BY_CHAIN_INDEX.items()]
    (OUT / "status-enums.md").write_text("\n".join(lines) + "\n")


def error_codes() -> None:
    codes: dict[str, set[str]] = {}
    for f in (ROOT / "app").rglob("*.py"):
        for m in re.finditer(r'code="([a-z_]+)"', f.read_text()):
            codes.setdefault(m.group(1), set()).add(str(f.relative_to(ROOT)))
    http = {"unauthorized": 401, "forbidden": 403, "not_found": 404, "conflict": 409, "unprocessable": 422, "chain_unavailable": 503, "validation_error": 422, "rate_limited": 429, "bad_request": 400}
    lines = ["# Error codes", "", 'Every error is `{"error": {"code", "message", "details"}}`. Codes below are generated from the source.', "",
             "## Generic", "", "| code | HTTP |", "|---|---|"] + [f"| `{k}` | {v} |" for k, v in http.items()]
    lines += ["", "## Domain codes", "", "| code | raised in |", "|---|---|"] + [f"| `{c}` | {', '.join(sorted(fs))} |" for c, fs in sorted(codes.items())]
    (OUT / "error-codes.md").write_text("\n".join(lines) + "\n")
    fe = ROOT / "frontend" / "src" / "lib"
    if fe.exists():
        (fe / "error-codes.json").write_text(__import__("json").dumps(sorted(set(codes) | set(http)), indent=1) + "\n")


def data_models() -> None:
    lines = ["# Data models", "", "Generated from SQLAlchemy metadata. Money columns are integer base units (`NUMERIC(78,0)` on PostgreSQL).", ""]
    for t in sorted(Base.metadata.tables.values(), key=lambda t: t.name):
        lines += [f"## {t.name}", "", "| column | type | null | key |", "|---|---|---|---|"]
        for c in t.columns:
            key = "PK" if c.primary_key else ("FK " + next(iter(c.foreign_keys)).target_fullname if c.foreign_keys else ("unique" if c.unique else ""))
            lines.append(f"| {c.name} | {c.type.__class__.__name__} | {'yes' if c.nullable else 'no'} | {key} |")
        lines.append("")
    (OUT / "data-models.md").write_text("\n".join(lines) + "\n")


def event_contracts() -> None:
    (OUT / "event-contracts.md").write_text('''# Event contracts

## WebSocket (`GET /api/v1/ws?token=<JWT>` or `?api_key=`)
Envelope: `{event_id, type, resource_id, timestamp, status, sequence, data}`. Users receive only events for resources they participate in; admins receive all.

| type | resource_id | status | data (selected) |
|---|---|---|---|
| `agent.status_changed` | agent id | new agent status | `previous_status` |
| `stream.started` / `stream.updated` / `stream.stopped` | stream id | stream status | `escrow_id`, `consumed_amount_base_units`, `settled_amount_base_units`, `authorized_limit_base_units`, `version`, `paused`, `last_usage_base_units`, `settlement_nonce` |
| `escrow.created` | escrow id | `CREATED` | `task_id`, `deposit_amount_base_units`, `payment_mode` |
| `escrow.released` | escrow id | `RELEASED` or `RESOLUTION` | `task_id`, `tx`, `resolution?` |
| `escrow.refunded` | escrow id | `REFUNDED` | `task_id`, `tx` |
| `verification.completed` | verification id | `verified` / `rejected` / `expired` | `task_id`, `escrow_id`, `escrow_status`, `method` |
| `transaction.confirmed` | transaction id | `confirmed` | `transaction_hash`, `transaction_type`, `resource_type`, `resource_id`, `block_number`, `escrow_status?` |
| `transaction.failed` | transaction id | `failed` | `transaction_type`, `resource_type`, `resource_id`, `error` |

Duplicate chain logs never produce duplicate events: the listener deduplicates on `(transaction_hash, log_index)` before applying.
`sequence` is monotonic per API process. Funding has no dedicated event: use `transaction.confirmed` (`data.escrow_status`).

## Webhooks
Same envelope as the WebSocket event, delivered as `POST` JSON. Headers: `X-VeriStream-Event`, `X-VeriStream-Delivery` (the event id),
`X-VeriStream-Signature: sha256=<hex HMAC-SHA256 of the raw body>` keyed with the secret shown once at webhook creation.
Delivery is retried 3 times (0s, 0.5s, 2s), redirects are not followed, and every attempt outcome is in `GET /webhooks/{id}/deliveries`.
Receivers must dedupe on `X-VeriStream-Delivery`.

## On-chain events indexed
AgentRegistered, AgentStatusChanged, EscrowCreated, EscrowFunded, StatusChanged, PaymentReleased, PaymentRefunded, DisputeOpened, DisputeResolved,
StreamPayout, StreamCreated, StreamCheckpoint, StreamStopped, VerificationRecorded, VerificationStatusChanged.
''')


if __name__ == "__main__":
    api_spec(); status_enums(); error_codes(); data_models(); event_contracts()
    print("wrote", sorted(p.name for p in OUT.iterdir()))
