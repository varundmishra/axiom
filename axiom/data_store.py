"""
Session-scoped DataFrame registry.

ADK tool_context.state can only hold JSON-serialisable values, so the actual
pandas DataFrames live in this process-level registry keyed by a session key
that we stash in tool_context.state.

For a single-instance Cloud Run / local run this is sufficient. For multi-
instance deployments, swap the in-memory dict for a Redis/GCS-backed cache.
"""

from __future__ import annotations

import threading
import uuid
from typing import Any

import pandas as pd

# {session_key: {source_id: DataFrame | {sheet_name: DataFrame}}}
_REGISTRY: dict[str, dict[str, Any]] = {}
_LOCK = threading.Lock()


def get_session_key(tool_context) -> str:
    """Return a stable per-session key, creating one on first use."""
    key = tool_context.state.get("_data_session_key")
    if not key:
        key = f"sess-{uuid.uuid4().hex[:12]}"
        tool_context.state["_data_session_key"] = key
    return key


def register_source(session_key: str, source_id: str, payload: Any) -> None:
    """Store a DataFrame (or dict of DataFrames for multi-sheet) in the registry."""
    with _LOCK:
        _REGISTRY.setdefault(session_key, {})[source_id] = payload


def get_source(session_key: str, source_id: str) -> Any | None:
    with _LOCK:
        return _REGISTRY.get(session_key, {}).get(source_id)


def list_sources(session_key: str) -> list[str]:
    with _LOCK:
        return sorted(_REGISTRY.get(session_key, {}).keys())


def get_session_data(session_key: str) -> dict[str, Any]:
    """All loaded data for this session — used as the namespace for code execution."""
    with _LOCK:
        return dict(_REGISTRY.get(session_key, {}))


def clear_session(session_key: str) -> None:
    with _LOCK:
        _REGISTRY.pop(session_key, None)


def describe_payload(payload: Any) -> dict[str, Any]:
    """Return a small JSON-friendly schema for a DataFrame or sheet dict."""
    if isinstance(payload, pd.DataFrame):
        return _describe_df(payload)
    if isinstance(payload, dict):
        return {
            "kind": "workbook",
            "sheets": {name: _describe_df(df) for name, df in payload.items()},
        }
    return {"kind": "unknown"}


def _describe_df(df: pd.DataFrame) -> dict[str, Any]:
    from axiom.code_runner import to_json_safe

    return {
        "kind": "dataframe",
        "rows": int(len(df)),
        "columns": [
            {"name": str(col), "dtype": str(dtype)}
            for col, dtype in df.dtypes.items()
        ],
        "preview": to_json_safe(df.head(5).to_dict(orient="records")),
    }
