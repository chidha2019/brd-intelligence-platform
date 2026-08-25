"""Deterministic hashes and sensitive-key detection shared by ingestion workflows."""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any

_SENSITIVE_KEY = re.compile(
    r"(^|[_-])(password|passwd|client[_-]?secret|access[_-]?token|refresh[_-]?token|"
    r"api[_-]?key|private[_-]?key|bearer[_-]?token|personal[_-]?access[_-]?token)($|[_-])",
    re.IGNORECASE,
)


def postgres_jsonb_text(value: Any) -> str:
    """Approximate PostgreSQL jsonb textual form for documentation and local comparison.

    The actual Bronze hash is calculated in PostgreSQL with sha256_jsonb($payload)
    to guarantee byte-for-byte equality with the database integrity constraint.
    """
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(", ", ": "))


def stable_content_hash(value: Any) -> str:
    canonical = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def sensitive_keys(value: Any, *, prefix: str = "") -> list[str]:
    findings: list[str] = []
    if isinstance(value, dict):
        for key, item in value.items():
            current = f"{prefix}.{key}" if prefix else str(key)
            if _SENSITIVE_KEY.search(str(key)):
                findings.append(current)
            findings.extend(sensitive_keys(item, prefix=current))
    elif isinstance(value, list):
        for index, item in enumerate(value):
            findings.extend(sensitive_keys(item, prefix=f"{prefix}[{index}]"))
    return findings


def assert_no_sensitive_keys(value: Any, *, label: str = "payload") -> None:
    findings = sensitive_keys(value)
    if findings:
        raise ValueError(f"{label} contains prohibited credential fields: {', '.join(findings)}")

