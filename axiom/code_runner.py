"""
Restricted Python executor for pandas analysis.

The agent generates pandas code. We run it with a curated namespace exposing
the loaded DataFrames + standard analysis libs. We block obvious foot-guns
(os, subprocess, open, __import__) but this is *not* a hardened sandbox —
deploy behind your own auth, do not expose to untrusted users.

Matplotlib charts created during execution are auto-captured as base64 PNGs
and returned in `result["charts"]`. The UI renders them inline.
"""

from __future__ import annotations

import base64
import builtins
import io
import json
import math
import re
import textwrap
import traceback
from datetime import date, datetime, timedelta
from typing import Any

# Force the non-interactive Agg backend BEFORE importing pyplot so matplotlib
# never tries to open a display in headless environments (Cloud Run, Docker).
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402


def to_json_safe(obj: Any) -> Any:
    """Recursively coerce pandas/numpy scalars to plain JSON-friendly types.

    pd.Timestamp / datetime / date / pd.Timedelta → ISO string
    np.integer → int, np.floating → float, NaN/±Inf → None
    np.ndarray → list, pd.NA → None
    """
    if obj is None:
        return None
    if isinstance(obj, (pd.Timestamp, datetime, date)):
        return obj.isoformat()
    if isinstance(obj, pd.Timedelta):
        return str(obj)
    if obj is pd.NaT or (isinstance(obj, float) and math.isnan(obj)):
        return None
    if isinstance(obj, float) and (math.isinf(obj)):
        return None
    try:
        if obj is pd.NA:
            return None
    except Exception:
        pass
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        v = float(obj)
        return None if (math.isnan(v) or math.isinf(v)) else v
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, np.ndarray):
        return [to_json_safe(x) for x in obj.tolist()]
    if isinstance(obj, dict):
        return {str(k): to_json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        return [to_json_safe(x) for x in obj]
    return obj

_BLOCKED = {
    "open", "exec", "eval", "compile", "__import__",
    "input", "exit", "quit", "breakpoint", "help",
    "globals", "locals", "vars", "dir", "memoryview",
}


def _safe_builtins() -> dict[str, Any]:
    bi = {}
    for name in dir(builtins):
        if name.startswith("_") or name in _BLOCKED:
            continue
        bi[name] = getattr(builtins, name)
    # Allow a controlled __import__ for whitelisted modules only.
    bi["__import__"] = _restricted_import
    return bi


_ALLOWED_MODULES = {
    "pandas", "pd", "numpy", "np", "math", "json", "re",
    "datetime", "statistics", "collections", "itertools", "functools",
    "decimal", "fractions",
    "matplotlib", "matplotlib.pyplot", "matplotlib.dates", "matplotlib.ticker",
    "matplotlib.colors", "matplotlib.patches",
}


def _restricted_import(name, *args, **kwargs):
    root = name.split(".")[0]
    if root not in _ALLOWED_MODULES:
        raise ImportError(
            f"Module '{name}' is not available in the analysis sandbox. "
            f"Allowed: {sorted(_ALLOWED_MODULES)}"
        )
    return __import__(name, *args, **kwargs)


def run_code(code: str, data_namespace: dict[str, Any]) -> dict[str, Any]:
    """Execute pandas code against the supplied data namespace.

    Returns a dict with stdout, the value of `result` if assigned, and any error.
    The caller should inject the user's loaded DataFrames into data_namespace.
    """
    code = textwrap.dedent(code).strip()
    if not code:
        return {"error": "Empty code block."}

    # Close any leftover figures from prior runs so we only capture this run's.
    plt.close("all")

    namespace: dict[str, Any] = {
        "__builtins__": _safe_builtins(),
        "pd": pd,
        "np": np,
        "plt": plt,
        "math": math,
        "json": json,
        "re": re,
        "date": date,
        "datetime": datetime,
        "timedelta": timedelta,
        **data_namespace,
    }

    stdout_buf = io.StringIO()

    # Capture print() output without giving the sandbox real stdout.
    def _capture_print(*args, sep=" ", end="\n", **_kwargs):
        stdout_buf.write(sep.join(str(a) for a in args))
        stdout_buf.write(end)

    namespace["__builtins__"]["print"] = _capture_print

    try:
        exec(code, namespace)  # noqa: S102 — intentional sandboxed exec
    except Exception:
        plt.close("all")
        return {
            "error": traceback.format_exc(limit=3),
            "stdout": stdout_buf.getvalue(),
        }

    charts = _capture_figures()
    result = namespace.get("result", None)
    out: dict[str, Any] = {
        "stdout": stdout_buf.getvalue(),
        "result_repr": _summarise(result) if result is not None else None,
        "result_kind": _kind(result),
    }
    if charts:
        out["charts"] = charts
        out["chart_count"] = len(charts)
    return out


def _capture_figures(max_figures: int = 6, dpi: int = 120) -> list[str]:
    """Encode every open matplotlib figure as a base64 PNG, then close it."""
    charts: list[str] = []
    fignums = plt.get_fignums()[:max_figures]
    for num in fignums:
        fig = plt.figure(num)
        try:
            buf = io.BytesIO()
            fig.tight_layout()
            fig.savefig(buf, format="png", dpi=dpi, bbox_inches="tight",
                        facecolor=fig.get_facecolor())
            buf.seek(0)
            charts.append(base64.b64encode(buf.read()).decode("ascii"))
        except Exception:
            # Don't let one bad figure poison the whole result.
            continue
        finally:
            plt.close(fig)
    plt.close("all")
    return charts


def _kind(value: Any) -> str:
    if isinstance(value, pd.DataFrame):
        return "dataframe"
    if isinstance(value, pd.Series):
        return "series"
    if isinstance(value, (int, float)):
        return "scalar"
    if isinstance(value, (list, tuple)):
        return "list"
    if isinstance(value, dict):
        return "dict"
    if value is None:
        return "none"
    return type(value).__name__


def _summarise(value: Any, max_rows: int = 200) -> Any:
    if isinstance(value, pd.DataFrame):
        truncated = value.head(max_rows)
        return {
            "shape": list(value.shape),
            "columns": [str(c) for c in value.columns],
            "rows": to_json_safe(truncated.to_dict(orient="records")),
            "truncated": len(value) > max_rows,
        }
    if isinstance(value, pd.Series):
        truncated = value.head(max_rows)
        return {
            "name": str(value.name) if value.name is not None else None,
            "length": int(len(value)),
            "index": to_json_safe(truncated.index.tolist()),
            "values": to_json_safe(truncated.to_list()),
            "truncated": len(value) > max_rows,
        }
    return to_json_safe(value)
