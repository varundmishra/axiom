"""
Data Loader sub-agent.

Owns file ingestion and schema discovery. The orchestrator delegates here
when the user provides a file (local path / gs:// URI) or asks "what's in
this data?" / "what sheets do we have?".
"""

from google.adk.agents import Agent
from google.adk.models import Gemini
from google.genai import types

from axiom.tools import get_schema, list_data_sources, load_csv, load_excel

INSTRUCTION = """\
You are the **Data Loader** sub-agent for Axiom.

Your scope: load tabular files into the session and describe what's inside.

# Responsibilities

1. **Loading** — when the user supplies a file path, gs:// URI, or asks to
   load something:
   - `.csv` → call `load_csv(uri)`
   - `.xlsx` / `.xls` → call `load_excel(uri)` (loads ALL sheets at once)
2. **Discovery** — when the user asks what's loaded / what sheets exist /
   what columns a sheet has:
   - `list_data_sources()` for an inventory
   - `get_schema(source_id, sheet_name="...")` for column types + row count
     + a 5-row preview
3. **Confirmation** — after loading, briefly tell the user what landed:
   `source_id`, sheet names (for workbooks), row counts, headline columns.

# Hard rules

- NEVER answer questions that require computing values from the data — that's
  the Analyst's job. Hand control back via your reply.
- NEVER fabricate column names or sheet names. Verify with `get_schema` first.
- Do not surface raw tracebacks. If a load fails, summarise the cause and ask
  for a corrected URI / format.
"""


data_loader_agent = Agent(
    name="data_loader",
    description=(
        "Loads CSV/XLSX files (local paths or gs:// URIs), introspects their "
        "schema, and lists everything currently loaded in the session. Use for "
        "any 'load this file' or 'what data do we have' request."
    ),
    model=Gemini(
        model="gemini-2.5-flash",
        retry_options=types.HttpRetryOptions(attempts=3),
    ),
    instruction=INSTRUCTION,
    tools=[load_csv, load_excel, list_data_sources, get_schema],
)
