"""Durable source synchronization queue for production semantic control planes."""

from celery import Celery

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "enterprise_semantic_hub",
    broker=settings.celery_broker_url.get_secret_value(),
    backend=settings.celery_result_backend.get_secret_value(),
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_default_queue="semantic_sync",
    task_default_delivery_mode="persistent",
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_track_started=True,
    task_time_limit=3600,
    task_soft_time_limit=3300,
    result_expires=86400,
    broker_connection_retry_on_startup=True,
    timezone="UTC",
    enable_utc=True,
)

