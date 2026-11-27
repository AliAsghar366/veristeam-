"""Deterministic task verification (MVP method).

Checks are pure functions of (task, evidence): output format, required fields, predefined criteria,
artifact hash integrity, timestamps and task / execution binding. TEE attestation and zkTLS are
future extensions behind the same `VerificationMethod` seam; nothing here claims to prove that an
AI computation was *correct* beyond the declared, checkable criteria.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable


def canonical_bytes(output: Any) -> bytes:
    if isinstance(output, str):
        return output.encode("utf-8")
    return json.dumps(output, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def artifact_hash_of(output: Any) -> str:
    return "0x" + hashlib.sha256(canonical_bytes(output)).hexdigest()


def evidence_reference(task_id: str, execution_id: str, artifact_hash: str) -> str:
    """Binds a proof to exactly one (task, execution, artifact): prevents replay / cross-task reuse."""
    return "0x" + hashlib.sha256(f"{task_id}|{execution_id}|{artifact_hash}".encode()).hexdigest()


@dataclass
class Check:
    name: str
    passed: bool
    detail: str = ""


@dataclass
class Outcome:
    checks: list[Check] = field(default_factory=list)
    expired: bool = False

    @property
    def passed(self) -> bool:
        return not self.expired and all(c.passed for c in self.checks)

    def as_dict(self) -> dict:
        return {"passed": self.passed, "expired": self.expired, "checks": [c.__dict__ for c in self.checks]}


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def verify(
    *,
    task_id: str,
    expected_execution_id: str,
    spec: dict,
    evidence: dict,
    accepted_at: datetime | None,
    deadline: datetime,
    now: datetime,
    artifact_used_elsewhere: Callable[[str], bool],
) -> Outcome:
    out = Outcome()
    add = lambda name, ok, detail="": out.checks.append(Check(name, bool(ok), detail))  # noqa: E731

    # 1. task / execution binding
    add("execution_binding", evidence.get("execution_id") == expected_execution_id, "evidence bound to this execution")

    output = evidence.get("output")
    # 2. non-empty output + format
    add("output_present", output not in (None, "", [], {}), "output must be non-empty")
    fmt = spec.get("output_format")
    if fmt == "json":
        add("output_format", isinstance(output, (dict, list)), "expected structured JSON output")
    elif fmt == "text":
        add("output_format", isinstance(output, str), "expected text output")

    # 3. required fields / predefined criteria
    required = spec.get("required_fields") or []
    if required:
        missing = [f for f in required if not (isinstance(output, dict) and f in output and output[f] not in (None, ""))]
        add("required_fields", not missing, f"missing: {missing}" if missing else "all present")
    text_repr = output if isinstance(output, str) else json.dumps(output, sort_keys=True, ensure_ascii=False)
    if "min_length" in spec:
        add("min_length", len(text_repr) >= int(spec["min_length"]), f"length {len(text_repr)} >= {spec['min_length']}")
    if "max_length" in spec:
        add("max_length", len(text_repr) <= int(spec["max_length"]), f"length {len(text_repr)} <= {spec['max_length']}")
    for needle in spec.get("must_contain") or []:
        add(f"must_contain:{needle}", str(needle).lower() in text_repr.lower())
    for field_name, expected in (spec.get("field_equals") or {}).items():
        add(f"field_equals:{field_name}", isinstance(output, dict) and output.get(field_name) == expected)
    for field_name, bounds in (spec.get("field_ranges") or {}).items():
        val = output.get(field_name) if isinstance(output, dict) else None
        ok = isinstance(val, (int, float)) and not isinstance(val, bool) and bounds[0] <= val <= bounds[1]
        add(f"field_range:{field_name}", ok, f"{val!r} within {bounds}")

    # 4. artifact hash integrity + replay
    declared = evidence.get("artifact_hash")
    computed = artifact_hash_of(output)
    add("artifact_hash", declared is not None and declared.lower() == computed, "hash of output matches declared artifact hash")
    add("artifact_not_replayed", not artifact_used_elsewhere(computed), "artifact has not been used for another task")

    # 5. timestamps
    completed = _parse_ts(evidence.get("completed_at"))
    add("timestamp_valid", completed is not None, "completed_at must be a valid timestamp")
    if completed is not None:
        add("completed_after_acceptance", accepted_at is None or completed >= accepted_at.replace(microsecond=0), "completed after acceptance")
        add("completed_before_deadline", completed <= deadline, "completed within deadline")
    if now > deadline:
        out.expired = True
        add("verification_in_time", False, "deadline elapsed before verification completed")
    return out
