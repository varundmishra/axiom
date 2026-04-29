# Axiom

> **Cymbal · Axiom** — chat with your spreadsheets, get math you can trust.

Multi-sheet analysis with **zero hallucinations**, powered by a multi-agent
ADK orchestrator deployed to Vertex AI Agent Engine. Every numeric answer is
derived from real pandas execution in a sandboxed environment — never the LLM
"remembering" your data.

```
                ┌─────────────────────────────────────────────┐
                │           Next.js UI (Cloud Run)            │
                │   • UI components (magicui + shadcn)        │
                │   • app/api/* Route Handlers (Node, ADC)    │
                │     ─ POST /api/session                     │
                │     ─ POST /api/upload  → GCS               │
                │     ─ POST /api/chat    (SSE stream)        │
                └─────────────────────┬───────────────────────┘
                                      │ Vertex AI REST (ADC)
                                      ▼
            ┌─────────────────────────────────────────────────┐
            │   Vertex AI Agent Engine                        │
            │   axiom — ADK multi-agent orchestrator          │
            │                                                 │
            │   ┌──────────────────────────────────────────┐  │
            │   │  Orchestrator (LlmAgent)                 │  │
            │   │  ─ reads user intent, picks a sub-agent  │  │
            │   └─────────┬─────────────┬──────────┬───────┘  │
            │             ▼             ▼          ▼          │
            │      ┌────────────┐ ┌──────────┐ ┌────────────┐ │
            │      │data_loader │ │ analyst  │ │visualiser  │ │
            │      │load_csv    │ │run_      │ │run_        │ │
            │      │load_excel  │ │analysis  │ │analysis    │ │
            │      │get_schema  │ │          │ │ + plt      │ │
            │      └─────┬──────┘ └────┬─────┘ └─────┬──────┘ │
            │            └─────────────┼─────────────┘        │
            │                          ▼                      │
            │   ┌──────────────────────────────────────────┐  │
            │   │  shared session-scoped registry          │  │
            │   │  • DataFrames per source_id              │  │
            │   │  • restricted pandas + matplotlib exec   │  │
            │   │  • auto-captured chart PNGs              │  │
            │   └──────────────────────────────────────────┘  │
            │                                                 │
            │   spans → Cloud Trace via OTLP/HTTP             │
            └────────────────────┬────────────────────────────┘
                                 │
                                 ▼
                          ┌──────────────┐
                          │   GCS        │
                          │  uploads     │
                          └──────────────┘
```

**No Flask middleman.** The Next.js Route Handlers call Vertex Agent Engine
directly using ADC; the UI never sees GCP credentials, the agent runs on
managed Vertex infrastructure.

## Why agentic, not a traditional pipeline?

A traditional "chat with your data" tool tends to follow a fixed pipeline:
parse intent → match a template → run a pre-canned query → render a fixed
chart type. It works for the queries the author imagined and breaks for
everything else.

This system is **agentic** in the strict sense:

1. **The model decides what to do next**, every turn. The orchestrator looks
   at the user's message + conversation history + what's currently loaded,
   then picks a sub-agent. The chosen sub-agent decides which tool to call,
   in what order, with what arguments. There is no fixed control flow.
2. **Multi-step reasoning across turns.** Loading a workbook, inspecting
   schemas, joining sheets, computing the answer, charting it — these can
   span 5-10 tool calls within one user turn. The model plans the sequence.
3. **Self-correction.** When `run_analysis` returns a Python traceback (wrong
   column name, type mismatch, missing sheet), the analyst reads the error,
   rewrites the code, retries — without surfacing the failure to the user.
4. **Specialisation via sub-agents.** Each sub-agent has a narrower prompt
   and only the tools it needs. The data-loader doesn't see `run_analysis`,
   so it can't accidentally try to compute anything; the analyst doesn't see
   `load_csv`, so it can't accidentally re-load. Tighter prompts → fewer
   wrong tool choices → better traces.
5. **Stateful context.** DataFrames load once and stay loaded for the
   conversation; sub-agents share them. The orchestrator can route a
   follow-up question to a different sub-agent without re-loading the file.

The value over a traditional pipeline:

| Traditional | This agent |
| --- | --- |
| Fixed query templates | Arbitrary pandas, derived from real schema |
| Hard-codes "if user says X, do Y" | Model reasons about each request |
| One chart type per template | Any chart matplotlib can render |
| Schema drift breaks queries | Agent inspects schema each turn |
| One sheet at a time | Joins across sheets when the question demands it |
| Returns model "guesses" | **Every number comes from real `run_analysis` output — verifiable in the trace** |

## How it stays accurate

The orchestrator delegates to one of three sub-agents based on intent. All
share a session-scoped DataFrame registry, so the data only loads once.

| Sub-agent     | Tools                                                                                    | Triggers on                                                |
| ------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `data_loader` | `load_csv`, `load_excel`, `list_data_sources`, `get_schema`                              | "load this", file paths / `gs://` URIs, "what's loaded?"   |
| `analyst`     | `list_data_sources`, `get_schema`, `run_analysis`                                        | totals, comparisons, joins, filters — any quantitative Q   |
| `visualiser`  | `list_data_sources`, `get_schema`, `run_analysis` (with chart-focused prompt)            | "plot", "chart", "graph", "show as a bar", "visualise"     |

Every numeric answer is forced through `run_analysis`, which executes pandas
in a restricted sandbox. The analyst/visualiser cannot quote a number they
didn't just compute. Matplotlib figures opened during execution are
auto-captured as base64 PNGs and rendered inline in the chat.

The sandbox blocks `os`, `subprocess`, `open()`, `__import__`, and only
allows `pandas`, `numpy`, `matplotlib`, and a curated stdlib set. It is not
a hardened security boundary — keep it behind your own auth.

## Repo layout

```
axiom/                              # repo root
├── axiom/                          # ADK agent package (App.name + dir name align)
│   ├── agent.py                    # LlmAgent orchestrator + sub_agents=[…]
│   ├── agents/
│   │   ├── data_loader.py          # data_loader_agent
│   │   ├── analyst.py              # analyst_agent
│   │   └── visualiser.py           # visualiser_agent
│   ├── tools.py                    # load_csv, load_excel, run_analysis, …
│   ├── data_store.py               # session-scoped DataFrame registry
│   ├── code_runner.py              # pandas sandbox + matplotlib capture
│   └── agent_runtime_app.py        # Vertex Agent Engine wrapper (AdkApp)
├── web/                            # Next.js + magicui UI
│   ├── app/
│   │   ├── api/                    # Route Handlers — call Agent Engine directly
│   │   │   ├── health/route.ts
│   │   │   ├── session/route.ts
│   │   │   ├── upload/route.ts     # multipart → GCS
│   │   │   └── chat/route.ts       # SSE bridge to streamQuery
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/                 # magicui + shadcn + app shells
│   ├── lib/
│   │   ├── agent-engine.ts         # Vertex REST client (ADC via google-auth-library)
│   │   ├── api.ts, types.ts, utils.ts
├── deployment/
│   ├── deploy_agent_engine.sh      # → Vertex Agent Engine
│   └── deploy_web.sh               # → Cloud Run (Next.js)
├── samples/
│   ├── generate_sample.py
│   └── acme_sales_2024_2026.xlsx   # 4 sheets, ≥200 rows each, FK-joinable
├── tests/
├── pyproject.toml
├── README.md
└── PLAN.md
```

## Prerequisites

- Python 3.11+ — install deps either way:
  - **`uv` users** (recommended): `uv sync`
  - **`pip` users**: `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
  - Add `-r requirements-dev.txt` for tests / linting.
- Node 20+
- A GCP project with billing enabled, and these APIs on:
  ```
  gcloud services enable aiplatform.googleapis.com storage.googleapis.com \
                          run.googleapis.com cloudbuild.googleapis.com \
                          artifactregistry.googleapis.com
  ```
- ADC for local dev:
  ```
  gcloud auth application-default login
  gcloud auth application-default set-quota-project YOUR_PROJECT
  gcloud config set project YOUR_PROJECT
  ```

> **`agents-cli` is optional.** All commands below show the no-install path
> using `adk` (which ships with `google-adk`, already in `requirements.txt`).
> If you already have `agents-cli` installed (`uv tool install google-agents-cli`)
> the equivalent commands are noted alongside.

---

## Local development

Three loops are supported. Pick whichever matches what you're iterating on.

### A. Iterating on the agent only (fastest)

Use the ADK playground — the standard ADK dev UI:

```bash
cd axiom
uv sync                              # or: pip install -r requirements.txt
cp .env.example .env                 # set GCP_PROJECT, GCP_REGION
uv run adk web .                     # opens http://localhost:8000
```

Equivalents (pick whichever you have):
- `python -m google.adk.cli web .`   *(plain pip install)*
- `agents-cli playground`            *(if you've installed agents-cli)*

Tool tracing, session inspection, and prompt editing all work out of the box.
Paste a local path (`/abs/path/to/acme_sales_2024_2026.xlsx`) or a `gs://`
URI in the playground chat to load data.

### B. Iterating on the UI **with the local agent** (full local stack — default)

The simplest path. Two processes — agent on `:8000`, UI on `:3000`. The Next
routes auto-fall-back to the playground when no Agent Engine is configured.

```bash
# Terminal 1 — local agent
uv run adk web .                     # or `agents-cli playground`

# Terminal 2 — Next UI
cd web
cp .env.example .env.local           # leave everything commented out
npm install
npm run dev                          # http://localhost:3000
```

That's it. `GET /api/health` reports `mode: "local"`. Uploaded files land in
`UPLOAD_DIR` (defaults to `/tmp/tts-uploads`) and the agent loads them by
absolute path — works because both processes share the machine.

If your playground runs on a different port, set `LOCAL_AGENT_URL` in
`web/.env.local`.

### C. Iterating on the UI **against a deployed Agent Engine** (prod parity)

```bash
cd web
cp .env.example .env.local
# Uncomment + set AGENT_ENGINE_RESOURCE_NAME, GCP_PROJECT, GCP_REGION,
# and GCS_UPLOAD_BUCKET. (Setting AGENT_ENGINE_RESOURCE_NAME is the switch.)
npm install
npm run dev
```

Next uses your local ADC to call Vertex AI — no service-account key needed
on disk. `GET /api/health` reports `mode: "remote"`.

---

## Deployment

### 1. Deploy the multi-agent orchestrator to Vertex Agent Engine

Pure Python (no `agents-cli` needed):

```bash
GCP_PROJECT=your-project \
GCP_REGION=us-central1 \
AGENT_ENGINE_STAGING_BUCKET=your-staging-bucket \
  ./deployment/deploy_agent_engine.sh
# Or directly:
#   uv run python deployment/deploy_agent_engine.py
```

If you already have `agents-cli`, this works too:

```bash
agents-cli deploy --project your-project --region us-central1 --target agent_runtime
```

Either way, capture the printed resource name — it's the
`projects/.../locations/.../reasoningEngines/<id>` you'll set as
`AGENT_ENGINE_RESOURCE_NAME` for the web service.

### 2. Create a GCS upload bucket

```bash
gcloud storage buckets create gs://your-uploads-bucket \
  --project=your-project --location=us-central1 --uniform-bucket-level-access
```

### 3. Deploy the Next.js UI to Cloud Run

```bash
GCP_PROJECT=your-project \
AGENT_ENGINE_RESOURCE_NAME=projects/your-project/locations/us-central1/reasoningEngines/<id> \
GCS_UPLOAD_BUCKET=your-uploads-bucket \
WEB_SERVICE_ACCOUNT=tts-web@your-project.iam.gserviceaccount.com \
  ./deployment/deploy_web.sh
```

The Cloud Run runtime service account needs:

```bash
gcloud projects add-iam-policy-binding your-project \
  --member=serviceAccount:tts-web@your-project.iam.gserviceaccount.com \
  --role=roles/aiplatform.user

gcloud storage buckets add-iam-policy-binding gs://your-uploads-bucket \
  --member=serviceAccount:tts-web@your-project.iam.gserviceaccount.com \
  --role=roles/storage.objectAdmin
```

If you skip `WEB_SERVICE_ACCOUNT`, Cloud Run uses the default Compute Engine
SA — works for a demo but you should grant it the same roles.

## Sample data

A realistic 4-sheet workbook lives at **`samples/acme_sales_2024_2026.xlsx`**:

| Sheet       | Rows  | Foreign keys                                        |
| ----------- | ----- | --------------------------------------------------- |
| `customers` | 250   | `customer_id` (PK)                                  |
| `products`  | 200   | `product_id` (PK)                                   |
| `orders`    | 1,500 | `customer_id` → customers, `product_id` → products  |
| `returns`   | 242   | `order_id` → orders                                 |

Signals baked in for verification: Electronics has the highest return rate
(~21%); discount % is heavier in Nov–Dec; Enterprise customers drive
disproportionate revenue per head.

**Try these prompts:**

```
Load samples/acme_sales_2024_2026.xlsx
What sheets are loaded and how many rows each?
Which 5 customers have spent the most? Show name, country, total spend.
Plot total revenue by month for 2025.
What's the return rate by category? Show as a bar chart.
For Enterprise customers in India, what's their avg order value?
Compare avg discount % in November/December vs other months.
What's the gross margin (price - cost) per category, weighted by quantity sold?
```

Regenerate the file with a new seed or extra sheets:

```bash
uv run --with pandas --with openpyxl python samples/generate_sample.py
```

## Observability

OpenTelemetry tracing is wired up via the **official ADK helpers** in
`google.adk.telemetry.google_cloud` (`get_gcp_resource()` +
`get_gcp_exporters(...)`), exporting to Cloud Trace via OTLP/HTTP. Setup is
idempotent and runs at agent module import time so it activates for both
`adk web .` (local) and Vertex Agent Engine (deployed).

Every LLM turn, sub-agent handoff, and tool call becomes a span — view in
[Cloud Trace Explorer](https://console.cloud.google.com/traces). Filter by
`service.name = axiom` to scope to this service.

Toggle in `.env`:

```ini
OTEL_ENABLED=true            # global on/off (default true)
OTEL_TRACES_ENABLED=true     # spans → Cloud Trace
OTEL_METRICS_ENABLED=false   # opt-in: → Cloud Monitoring
OTEL_LOGS_ENABLED=false      # opt-in: → Cloud Logging via OTel pipeline
OTEL_SERVICE_NAME=axiom
# OTEL_SERVICE_VERSION=v1     # defaults to $COMMIT_SHA or "dev"
```

Optional GenAI prompt/response capture to GCS (off by default for cost +
privacy):

```ini
LOGS_BUCKET_NAME=your-logs-bucket
OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=NO_CONTENT
```

## Environment variables

### `.env` (Python / agent side, local + deploy)

| Variable                   | Required | Description                                            |
| -------------------------- | -------- | ------------------------------------------------------ |
| `GCP_PROJECT`              | Yes      | Project ID                                             |
| `GCP_REGION`               | Yes      | Vertex region (default `us-central1`)                  |
| `GOOGLE_GENAI_USE_VERTEXAI`| Yes      | Must be `True`                                         |
| `OTEL_ENABLED`             | No       | Master switch for tracing (default `true`)             |
| `OTEL_TRACES_ENABLED`      | No       | Cloud Trace export (default `true`)                    |
| `OTEL_METRICS_ENABLED`     | No       | Cloud Monitoring export (default `false`)              |
| `OTEL_LOGS_ENABLED`        | No       | Cloud Logging via OTel (default `false`)               |
| `OTEL_SERVICE_NAME`        | No       | Span service name (default `axiom`)        |
| `LOGS_BUCKET_NAME`         | No       | GCS bucket for prompt/response capture                 |

### `web/.env.local` (Next.js, local + Cloud Run)

| Variable                       | Required | Description                                          |
| ------------------------------ | -------- | ---------------------------------------------------- |
| `AGENT_ENGINE_RESOURCE_NAME`   | Yes      | Full reasoningEngines resource name                  |
| `GCP_PROJECT`                  | Yes      | Project hosting the Agent Engine                     |
| `GCP_REGION`                   | Yes      | Region of the Agent Engine                           |
| `GCS_UPLOAD_BUCKET`            | Yes      | Bucket the upload route writes to                    |

## Troubleshooting

| Symptom                                                            | Fix                                                                                                                     |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `/api/health` returns `mode: "uninitialised"`                       | `AGENT_ENGINE_RESOURCE_NAME` not set in Next env                                                                        |
| `403 PERMISSION_DENIED` on Vertex AI                                | Service account / your user lacks `roles/aiplatform.user`                                                               |
| `403` on GCS upload                                                 | Service account lacks `roles/storage.objectAdmin` on the bucket                                                         |
| `Quota project mismatch`                                            | `gcloud auth application-default set-quota-project $GCP_PROJECT`                                                        |
| Agent answers a number that doesn't match the data                  | Open the tool strip in the message — `run_analysis` should be the source. If it wasn't called, retry with "use run_analysis to …" |
| `adk web` / `agents-cli playground` fails to start                  | Install deps first (`uv sync` or `pip install -r requirements.txt`); verify with `uv run python -c "import axiom.agent"` |
| Cold-start latency on Cloud Run                                     | Bump min instances: `gcloud run services update axiom-web --min-instances 1`                                |

## Architecture decisions

- **Multi-agent ADK** rather than one monolithic agent — clear separation of
  load / analyse / visualise responsibilities, each with a tighter prompt.
- **No Python middleman in production** — the Next.js Route Handlers call
  Vertex Agent Engine directly using ADC. Less infra, no cold-start penalty
  on a separate service, no auth-juggling between two services.
- **Local dev split** — agent iteration uses the ADK playground (`adk web .` or `agents-cli playground`)
  (instant, no UI overhead); UI iteration runs Next against a deployed Agent
  Engine (matches prod exactly, no emulator divergence).
- **Process-level DataFrame registry** keyed by ADK session — fast and simple
  for the Agent Engine's per-session execution model.
- **Charts auto-captured** — any `plt.figure(...)` opened during
  `run_analysis` is encoded as a base64 PNG and forwarded to the UI; no
  separate `make_chart` tool to confuse the agent.

## License

MIT.
