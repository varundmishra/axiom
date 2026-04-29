"""
OpenTelemetry setup for axiom — official ADK pattern.

Uses ADK's own GCP-aware helpers:
  • google.adk.telemetry.google_cloud.get_gcp_resource() for service attributes
  • google.adk.telemetry.google_cloud.get_gcp_exporters() for the
    Cloud Trace / Cloud Monitoring / Cloud Logging exporters

The exporters are wired into a TracerProvider / MeterProvider / LoggerProvider
that we set globally. ADK's `tracer` is a ProxyTracer that resolves to whatever
global provider is set, so once `setup_telemetry()` runs every ADK span lands
in Cloud Trace.

Idempotent — safe to call from both the local entry point (`adk web .` →
axiom/agent.py module init) and the deployed entry point
(Vertex Agent Engine → agent_runtime_app.py:set_up).

Env vars (loaded by `python-dotenv` from the repo-root `.env`)
─────────────────────────────────────────────────────────────
  OTEL_ENABLED                  default: true       — global on/off
  OTEL_TRACES_ENABLED           default: true
  OTEL_METRICS_ENABLED          default: false
  OTEL_LOGS_ENABLED             default: false
  OTEL_SERVICE_NAME             default: axiom
  OTEL_SERVICE_VERSION          default: COMMIT_SHA or "dev"
  GCP_PROJECT / GOOGLE_CLOUD_PROJECT  (already required for the agent)

  Optional prompt/response capture (off unless both are set):
    LOGS_BUCKET_NAME            GCS bucket (no `gs://` prefix)
    OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT
                                NO_CONTENT (default if enabled) | SPAN_ONLY
"""

from __future__ import annotations

import logging
import os

logger = logging.getLogger(__name__)

# Module-level guard — set up OTEL exactly once per process.
_INITIALISED = False


def setup_telemetry() -> None:
    """Configure ADK telemetry → Google Cloud. Idempotent."""
    global _INITIALISED
    if _INITIALISED:
        return

    if _flag("OTEL_ENABLED", True) is False:
        logger.info("OTEL disabled via OTEL_ENABLED=false — skipping setup.")
        _INITIALISED = True
        return

    enable_traces = _flag("OTEL_TRACES_ENABLED", True)
    enable_metrics = _flag("OTEL_METRICS_ENABLED", False)
    enable_logs = _flag("OTEL_LOGS_ENABLED", False)

    if not (enable_traces or enable_metrics or enable_logs):
        logger.info("OTEL: all signals disabled — nothing to set up.")
        _INITIALISED = True
        return

    try:
        from google.adk.telemetry.google_cloud import (
            get_gcp_exporters,
            get_gcp_resource,
        )
    except ImportError as exc:  # pragma: no cover
        logger.warning("ADK telemetry helpers unavailable, skipping: %s", exc)
        _INITIALISED = True
        return

    # Resource attributes: service.name, service.namespace, service.version,
    # plus GCP project/region detected via get_gcp_resource().
    service_name = os.environ.get("OTEL_SERVICE_NAME", "axiom")
    service_version = (
        os.environ.get("OTEL_SERVICE_VERSION")
        or os.environ.get("COMMIT_SHA")
        or "dev"
    )

    from opentelemetry.sdk.resources import Resource
    base = get_gcp_resource()
    resource = base.merge(Resource.create({
        "service.name": service_name,
        "service.namespace": "axiom",
        "service.version": service_version,
    }))

    hooks = get_gcp_exporters(
        enable_cloud_tracing=enable_traces,
        enable_cloud_metrics=enable_metrics,
        enable_cloud_logging=enable_logs,
    )

    if enable_traces:
        _install_tracer_provider(resource, hooks.span_processors)
    if enable_metrics:
        _install_meter_provider(resource, hooks.metric_readers)
    if enable_logs:
        _install_logger_provider(resource, hooks.log_record_processors)

    logger.info(
        "OTEL configured (service=%s, version=%s) | traces=%s metrics=%s logs=%s",
        service_name, service_version, enable_traces, enable_metrics, enable_logs,
    )

    # Optional GenAI prompt/response capture to GCS (uses ADK env vars).
    _maybe_configure_genai_capture(service_version)

    # Hint to Vertex Agent Engine that we want its built-in telemetry too.
    os.environ.setdefault("GOOGLE_CLOUD_AGENT_ENGINE_ENABLE_TELEMETRY", "true")

    _INITIALISED = True


# ── helpers ──────────────────────────────────────────────────────────────────

def _flag(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() not in ("0", "false", "no", "off")


def _install_tracer_provider(resource, span_processors) -> None:
    if not span_processors:
        logger.warning("OTEL traces enabled but no span processors returned.")
        return
    from opentelemetry import trace
    from opentelemetry.sdk.trace import TracerProvider

    provider = TracerProvider(resource=resource)
    for sp in span_processors:
        provider.add_span_processor(sp)
    trace.set_tracer_provider(provider)


def _install_meter_provider(resource, metric_readers) -> None:
    if not metric_readers:
        logger.warning("OTEL metrics enabled but no metric readers returned.")
        return
    from opentelemetry import metrics
    from opentelemetry.sdk.metrics import MeterProvider

    metrics.set_meter_provider(MeterProvider(resource=resource, metric_readers=metric_readers))


def _install_logger_provider(resource, log_record_processors) -> None:
    if not log_record_processors:
        logger.warning("OTEL logs enabled but no log record processors returned.")
        return
    from opentelemetry import _logs as logs_api
    from opentelemetry.sdk._logs import LoggerProvider

    provider = LoggerProvider(resource=resource)
    for lrp in log_record_processors:
        provider.add_log_record_processor(lrp)
    logs_api.set_logger_provider(provider)


def _maybe_configure_genai_capture(service_version: str) -> None:
    """Wire up the optional prompt/response upload pipeline (GCS)."""
    bucket = os.environ.get("LOGS_BUCKET_NAME")
    capture = os.environ.get(
        "OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT", "false"
    )
    if not bucket or capture.lower() == "false":
        return

    if capture.lower() in ("true", "1", "yes"):
        capture = "NO_CONTENT"
        os.environ["OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT"] = capture

    os.environ.setdefault("OTEL_INSTRUMENTATION_GENAI_UPLOAD_FORMAT", "jsonl")
    os.environ.setdefault("OTEL_INSTRUMENTATION_GENAI_COMPLETION_HOOK", "upload")
    os.environ.setdefault(
        "OTEL_SEMCONV_STABILITY_OPT_IN", "gen_ai_latest_experimental"
    )
    path = os.environ.get("GENAI_TELEMETRY_PATH", "completions")
    os.environ.setdefault(
        "OTEL_INSTRUMENTATION_GENAI_UPLOAD_BASE_PATH",
        f"gs://{bucket}/{path}",
    )
    logger.info(
        "GenAI prompt/response capture enabled (mode=%s, bucket=gs://%s/%s)",
        capture, bucket, path,
    )
