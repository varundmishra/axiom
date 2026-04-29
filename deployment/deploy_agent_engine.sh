#!/usr/bin/env bash
# Thin wrapper around deploy_agent_engine.py. The real logic lives there so
# that anyone without `agents-cli` (or even bash) can deploy with just Python.
#
# Required env vars:
#   GCP_PROJECT
#   GCP_REGION                    default us-central1
#   AGENT_ENGINE_STAGING_BUCKET   GCS bucket Vertex uses to stage code
#
# Run from the project root.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Prefer uv if available (handles venv automatically), else fall back to
# system python (the user's responsibility to have requirements.txt installed).
if command -v uv >/dev/null 2>&1; then
  exec uv run python deployment/deploy_agent_engine.py "$@"
else
  exec python deployment/deploy_agent_engine.py "$@"
fi
