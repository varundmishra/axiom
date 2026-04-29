"""
Agent tools — load tabular data from local paths or GCS, inspect schemas,
and execute pandas analysis. All answers come from `run_analysis`; the agent
must never invent numbers.
"""

from __future__ import annotations

import io
import os
import re
from typing import Any
from urllib.parse import urlparse

import pandas as pd

from axiom.code_runner import run_code
from axiom.data_store import (
    describe_payload,
    get_session_data,
    get_session_key,
    list_sources,
    register_source,
)

_GCS_PREFIX = "gs://"


def _is_gcs(uri: str) -> bool:
    return uri.startswith(_GCS_PREFIX)


def _read_bytes(uri: str) -> bytes:
    """Read a file from a local path or a gs:// URI."""
    if _is_gcs(uri):
        from google.cloud import storage  # lazy import

        parsed = urlparse(uri)
        bucket_name = parsed.netloc
        blob_name = parsed.path.lstrip("/")
        if not bucket_name or not blob_name:
            raise ValueError(f"Invalid GCS URI: {uri!r}")
        client = storage.Client()
        return client.bucket(bucket_name).blob(blob_name).download_as_bytes()
    if not os.path.isfile(uri):
        raise FileNotFoundError(f"File not found: {uri!r}")
    with open(uri, "rb") as f:
        return f.read()


def _slugify(name: str) -> str:
    name = re.sub(r"[^A-Za-z0-9_]+", "_", name).strip("_")
    if not name or name[0].isdigit():
        name = f"src_{name}"
    return name.lower()


def _source_id_from_uri(uri: str) -> str:
    base = uri.rsplit("/", 1)[-1]
    base = base.rsplit(".", 1)[0]
    return _slugify(base) or "data"


# ── Tool implementations ────────────────────────────────────────────────────

def load_csv(uri: str, tool_context) -> dict[str, Any]:
    """Load a CSV file from a local path or gs:// URI as a pandas DataFrame.

    The DataFrame becomes available in the analysis sandbox under `source_id`.
    Use `run_analysis` afterwards to query it.

    Args:
        uri: Local file path or gs://bucket/key.csv URI.

    Returns:
        Dict with source_id, schema (columns + dtypes + row count + first 5 rows).
    """
    try:
        raw = _read_bytes(uri)
        df = pd.read_csv(io.BytesIO(raw))
    except Exception as exc:
        return {"error": f"Failed to load CSV {uri!r}: {exc}"}

    source_id = _source_id_from_uri(uri)
    session_key = get_session_key(tool_context)
    register_source(session_key, source_id, df)
    schema = describe_payload(df)
    return {
        "source_id": source_id,
        "uri": uri,
        "kind": "csv",
        "schema": schema,
        "message": (
            f"Loaded CSV '{uri}' as `{source_id}` ({schema['rows']} rows, "
            f"{len(schema['columns'])} columns). Use run_analysis with "
            f"`{source_id}` to query it."
        ),
    }


def load_excel(uri: str, tool_context) -> dict[str, Any]:
    """Load an Excel workbook from a local path or gs:// URI. ALL sheets are loaded.

    Each sheet becomes a DataFrame accessible in the analysis sandbox via
    `source_id["sheet_name"]`. Use `list_data_sources` and `get_schema` to
    discover sheet names before querying.

    Args:
        uri: Local file path or gs://bucket/key.xlsx URI.

    Returns:
        Dict with source_id, sheet count, and per-sheet schema.
    """
    try:
        raw = _read_bytes(uri)
        # sheet_name=None loads every sheet into a dict {sheet_name: DataFrame}
        sheets = pd.read_excel(io.BytesIO(raw), sheet_name=None, engine="openpyxl")
    except Exception as exc:
        return {"error": f"Failed to load Excel {uri!r}: {exc}"}

    if not sheets:
        return {"error": f"No sheets found in workbook {uri!r}"}

    source_id = _source_id_from_uri(uri)
    session_key = get_session_key(tool_context)
    register_source(session_key, source_id, sheets)
    schema = describe_payload(sheets)
    return {
        "source_id": source_id,
        "uri": uri,
        "kind": "excel",
        "sheet_count": len(sheets),
        "schema": schema,
        "message": (
            f"Loaded workbook '{uri}' as `{source_id}` with {len(sheets)} "
            f"sheet(s): {list(sheets.keys())}. "
            f"Access sheets via `{source_id}['<sheet_name>']` in run_analysis."
        ),
    }


def list_data_sources(tool_context) -> dict[str, Any]:
    """List every data source loaded in this session, with sheet info for workbooks."""
    session_key = get_session_key(tool_context)
    sources = list_sources(session_key)
    if not sources:
        return {
            "sources": [],
            "message": (
                "No data loaded yet. Ask the user to upload a CSV/XLSX file or "
                "provide a gs:// URI, then call load_csv or load_excel."
            ),
        }
    data = get_session_data(session_key)
    summary = []
    for sid in sources:
        payload = data[sid]
        if isinstance(payload, pd.DataFrame):
            summary.append({
                "source_id": sid,
                "kind": "dataframe",
                "rows": len(payload),
                "columns": [str(c) for c in payload.columns],
            })
        elif isinstance(payload, dict):
            summary.append({
                "source_id": sid,
                "kind": "workbook",
                "sheets": [
                    {
                        "name": name,
                        "rows": len(df),
                        "columns": [str(c) for c in df.columns],
                    }
                    for name, df in payload.items()
                ],
            })
    return {"sources": summary}


def get_schema(source_id: str, tool_context, sheet_name: str = "") -> dict[str, Any]:
    """Return detailed schema for a loaded source (or a specific sheet of a workbook).

    Args:
        source_id: ID returned by load_csv/load_excel.
        sheet_name: Optional sheet name when the source is a workbook.

    Returns:
        Schema dict with columns, dtypes, row count, and a 5-row preview.
    """
    session_key = get_session_key(tool_context)
    data = get_session_data(session_key)
    if source_id not in data:
        return {
            "error": f"Source '{source_id}' is not loaded. Available: {list(data.keys())}"
        }
    payload = data[source_id]
    if isinstance(payload, dict):
        if not sheet_name:
            return describe_payload(payload)
        if sheet_name not in payload:
            return {
                "error": f"Sheet '{sheet_name}' not in '{source_id}'. "
                f"Available sheets: {list(payload.keys())}"
            }
        return describe_payload(payload[sheet_name])
    return describe_payload(payload)


def run_analysis(python_code: str, tool_context) -> dict[str, Any]:
    """Execute Python (pandas) against the loaded data and return the result.

    THIS IS THE ONLY SOURCE OF TRUTH for any numeric answer, aggregation, or
    fact about the data. Never quote numbers from `get_schema` previews —
    always re-derive them with this tool.

    The execution namespace exposes:
      - Every loaded source by its source_id
        - DataFrame for CSVs
        - dict[str, DataFrame] keyed by sheet name for workbooks
      - pandas as `pd`, numpy as `np`, plus math, json, re, datetime
    Assign your final answer to a variable named `result`.

    Args:
        python_code: Pandas code. Assign the answer to `result`.

    Returns:
        Dict with stdout, result_repr (the value), result_kind, or error.
    """
    session_key = get_session_key(tool_context)
    namespace = get_session_data(session_key)
    if not namespace:
        return {
            "error": (
                "No data loaded. Call load_csv or load_excel first, or ask the "
                "user to upload a file."
            )
        }
    return run_code(python_code, namespace)
