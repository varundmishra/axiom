#!/usr/bin/env bash
# Deploy the Next.js web frontend to Cloud Run.
#
# This frontend talks DIRECTLY to Vertex Agent Engine — there is no Flask
# middleman. The Cloud Run runtime service account must have:
#   - roles/aiplatform.user           (to call Agent Engine)
#   - roles/storage.objectAdmin       (on GCS_UPLOAD_BUCKET)
#
# Required env vars:
#   GCP_PROJECT
#   AGENT_ENGINE_RESOURCE_NAME    full reasoningEngine resource name
#   GCS_UPLOAD_BUCKET             bucket the UI uploads files into
# Optional:
#   GCP_REGION                    default us-central1
#   WEB_SERVICE_NAME              default axiom-web
#   WEB_SERVICE_ACCOUNT           email of a dedicated runtime SA (recommended)

set -euo pipefail

PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${WEB_SERVICE_NAME:-axiom-web}"
RES="${AGENT_ENGINE_RESOURCE_NAME:-}"
BUCKET="${GCS_UPLOAD_BUCKET:-}"
SA_FLAG=()

if [[ -z "$PROJECT" ]]; then
  echo "GCP_PROJECT is not set." >&2; exit 1
fi
if [[ -z "$RES" ]]; then
  echo "AGENT_ENGINE_RESOURCE_NAME is not set — deploy the agent first via deploy_agent_engine.sh." >&2; exit 1
fi
if [[ -z "$BUCKET" ]]; then
  echo "GCS_UPLOAD_BUCKET is not set — needed for file uploads." >&2; exit 1
fi
if [[ -n "${WEB_SERVICE_ACCOUNT:-}" ]]; then
  SA_FLAG=(--service-account "$WEB_SERVICE_ACCOUNT")
fi

ENV_VARS="AGENT_ENGINE_RESOURCE_NAME=$RES"
ENV_VARS+=",GCP_PROJECT=$PROJECT"
ENV_VARS+=",GCP_REGION=$REGION"
ENV_VARS+=",GCS_UPLOAD_BUCKET=$BUCKET"

echo "Deploying web frontend to Cloud Run"
echo "  project:        $PROJECT"
echo "  region:         $REGION"
echo "  service:        $SERVICE"
echo "  agent engine:   $RES"
echo "  upload bucket:  $BUCKET"

gcloud run deploy "$SERVICE" \
  --source ./web \
  --project "$PROJECT" \
  --region "$REGION" \
  --dockerfile Dockerfile \
  --allow-unauthenticated \
  --memory 1Gi \
  --cpu 1 \
  --timeout 300 \
  --set-env-vars="$ENV_VARS" \
  "${SA_FLAG[@]}"

echo
echo "Web frontend deployed. Open the URL in a browser."
