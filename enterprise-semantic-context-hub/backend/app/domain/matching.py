"""Deterministic, explainable semantic candidate scoring; scores never certify assets."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from difflib import SequenceMatcher

_SEPARATOR = re.compile(r"[^a-z0-9]+")
_CAMEL_CASE = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")

_TYPE_GROUPS = {
    "string": {"string", "varchar", "char", "text", "nvarchar", "character varying"},
    "integer": {"int", "integer", "bigint", "smallint", "long", "short"},
    "decimal": {"decimal", "numeric", "double", "float", "real", "number"},
    "boolean": {"boolean", "bool", "bit"},
    "date": {"date"},
    "timestamp": {"timestamp", "datetime", "timestamp_ntz", "timestamptz"},
}


@dataclass(frozen=True, slots=True)
class MatchSignals:
    lexical_score: float
    semantic_score: float
    aggregate_score: float
    exact_normalized_name: bool
    token_overlap: float
    domain_matches: bool
    data_type_compatible: bool
    classification_compatible: bool
    authoritative_mapping_exists: bool

    def to_dict(self) -> dict:
        return asdict(self)


def normalize_name(value: str | None) -> str:
    if not value:
        return ""
    spaced = _CAMEL_CASE.sub("_", value)
    return _SEPARATOR.sub("_", spaced.lower()).strip("_")


def tokenize(value: str | None) -> set[str]:
    return {token for token in normalize_name(value).split("_") if token}


def normalized_type(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = re.sub(r"\s*\(.*\)$", "", value.strip().lower())
    for group, values in _TYPE_GROUPS.items():
        if cleaned in values:
            return group
    return cleaned


def are_types_compatible(business_type: str | None, technical_type: str | None) -> bool:
    if not business_type or not technical_type:
        return True
    return normalized_type(business_type) == normalized_type(technical_type)


def calculate_match(
    *,
    business_name: str,
    technical_name: str,
    business_domain: str | None,
    technical_domain: str | None,
    business_type: str | None = None,
    technical_type: str | None = None,
    authoritative_mapping: bool = False,
    classification_compatible: bool = True,
) -> MatchSignals:
    left = normalize_name(business_name)
    right = normalize_name(technical_name)
    left_tokens, right_tokens = tokenize(left), tokenize(right)
    union = left_tokens | right_tokens
    overlap = len(left_tokens & right_tokens) / len(union) if union else 0.0
    lexical = SequenceMatcher(None, left, right).ratio() if left and right else 0.0
    exact = left == right and bool(left)
    domain_matches = bool(business_domain and technical_domain) and (
        normalize_name(business_domain) == normalize_name(technical_domain)
    )
    datatype_compatible = are_types_compatible(business_type, technical_type)
    semantic = min(1.0, overlap * 0.75 + lexical * 0.25 + (0.12 if exact else 0.0))
    aggregate = min(
        1.0,
        lexical * 0.35
        + semantic * 0.35
        + (0.10 if domain_matches else 0.0)
        + (0.05 if datatype_compatible else 0.0)
        + (0.15 if authoritative_mapping else 0.0),
    )
    return MatchSignals(
        lexical_score=round(lexical, 6),
        semantic_score=round(semantic, 6),
        aggregate_score=round(aggregate, 6),
        exact_normalized_name=exact,
        token_overlap=round(overlap, 6),
        domain_matches=domain_matches,
        data_type_compatible=datatype_compatible,
        classification_compatible=classification_compatible,
        authoritative_mapping_exists=authoritative_mapping,
    )

