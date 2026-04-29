"""
Deploy the Axiom multi-agent orchestrator to Vertex AI Agent Engine.

No `agents-cli` required — uses the Vertex SDK directly
(`vertexai.agent_engines.create`).

Usage:
  GCP_PROJECT=your-project GCP_REGION=us-central1 \
  AGENT_ENGINE_STAGING_BUCKET=your-staging-bucket \
    python deployment/deploy_agent_engine.py

Required env vars:
  GCP_PROJECT
  GCP_REGION                       (default us-central1)
  AGENT_ENGINE_STAGING_BUCKET      a GCS bucket Vertex uses to stage code

Prints the deployed reasoning-engine resource name on success — set this as
AGENT_ENGINE_RESOURCE_NAME for the web service.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Make sure `app/` is importable when running from the repo root
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def main() -> None:
    project = os.environ.get("GCP_PROJECT")
    region = os.environ.get("GCP_REGION", "us-central1")
    bucket = os.environ.get("AGENT_ENGINE_STAGING_BUCKET")

    if not project:
        sys.exit("GCP_PROJECT is not set.")
    if not bucket:
        sys.exit("AGENT_ENGINE_STAGING_BUCKET is not set — Vertex needs a GCS bucket to stage code.")

    print(f"Deploying Axiom to Vertex Agent Engine")
    print(f"  project: {project}")
    print(f"  region:  {region}")
    print(f"  staging: gs://{bucket}")

    import vertexai
    from vertexai import agent_engines

    vertexai.init(project=project, location=region, staging_bucket=f"gs://{bucket}")

    # Import AFTER vertexai.init so module-level google.auth doesn't grab the
    # wrong project.
    from axiom.agent_runtime_app import agent_runtime

    # Read runtime requirements from requirements.txt so they stay in sync.
    requirements = [
        line.strip()
        for line in (ROOT / "requirements.txt").read_text().splitlines()
        if line.strip() and not line.startswith("#")
    ]

    remote = agent_engines.create(
        agent_engine=agent_runtime,
        requirements=requirements,
        extra_packages=[str(ROOT / "app")],
        display_name="Axiom",
        description="Multi-sheet pandas analysis agent (data_loader + analyst + visualiser).",
    )

    print()
    print("✓ Deployed.")
    print(f"  resource_name = {remote.resource_name}")
    print()
    print("Set this as AGENT_ENGINE_RESOURCE_NAME in web/.env.local for the UI.")


if __name__ == "__main__":
    main()
