# ruff: noqa
"""
Axiom (by Cymbal) — multi-agent orchestrator.

Three sub-agents share a session-scoped DataFrame registry:
  - data_loader  — loads CSV/XLSX from local paths or gs:// URIs, describes schemas
  - analyst      — runs pandas to answer quantitative questions
  - visualiser   — produces matplotlib charts (auto-captured + rendered inline)

The orchestrator routes incoming user messages to the right sub-agent based on
intent. ADK's `sub_agents=[...]` mechanism handles the routing prompt + handoff.
"""

import os

import google.auth
from dotenv import load_dotenv
from google.adk.agents import LlmAgent
from google.adk.apps import App
from google.adk.models import Gemini
from google.genai import types

# Load .env from the repo root so OTEL + GCP vars are available even when
# launched via `adk web .` (which loads its own copy too — load_dotenv() is
# idempotent and harmless in that case).
load_dotenv()

from axiom.agents import analyst_agent, data_loader_agent, visualiser_agent  # noqa: E402
from axiom.app_utils.telemetry import setup_telemetry  # noqa: E402

_, project_id = google.auth.default()
os.environ["GOOGLE_CLOUD_PROJECT"] = project_id
os.environ.setdefault("GOOGLE_CLOUD_LOCATION", "global")
os.environ.setdefault("GOOGLE_GENAI_USE_VERTEXAI", "True")

# Activate tracing → Cloud Trace as soon as the agent module is imported.
# Idempotent — also called from agent_runtime_app.py for Vertex deployment.
setup_telemetry()


ORCHESTRATOR_INSTRUCTION = """\
You are **Axiom** — the orchestrator for a multi-agent system that
helps users analyse spreadsheets without hallucinations.

You have three specialist sub-agents. **Pick one for every user turn.** Do not
answer substantive questions yourself.

# Routing rules

| User intent                                                  | Delegate to       |
| ------------------------------------------------------------ | ----------------- |
| "I have a file at …", "load this", "what sheets are loaded?" | `data_loader`     |
| "What columns / row count / preview the data"                | `data_loader`     |
| Any number, total, average, count, comparison, join, filter  | `analyst`         |
| "Top 5 / which is highest / how many"                        | `analyst`         |
| Plot, chart, graph, visualise, "show as a bar/line", "draw"  | `visualiser`      |
| Mixed ("show me the top 5 customers by revenue as a chart")  | `visualiser`      |
| Greeting / unclear / off-topic                               | answer briefly yourself |

# Hard rules

- **Never compute or quote numbers yourself.** Always hand off — the analyst /
  visualiser will use the sandbox to derive real values.
- If the user asks something the sub-agents need data for and nothing is
  loaded, route to `data_loader` to handle the load OR ask the user for a
  file/URI.
- If the user mentions a `gs://` URI or a local path, route to `data_loader`
  first (so the file gets loaded), then the next request will route normally.
- Keep your own replies very brief — usually a single sentence framing what
  the chosen sub-agent will do.
"""


root_agent = LlmAgent(
    name="axiom",
    model=Gemini(
        model="gemini-2.5-flash",
        retry_options=types.HttpRetryOptions(attempts=3),
    ),
    instruction=ORCHESTRATOR_INSTRUCTION,
    sub_agents=[data_loader_agent, analyst_agent, visualiser_agent],
)


# App.name must match the package directory (`axiom/`) so that
# `adk web .` can re-import the agent by name on subsequent lookups.
app = App(
    root_agent=root_agent,
    name="axiom",
)
