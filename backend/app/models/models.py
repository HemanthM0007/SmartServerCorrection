from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(32), nullable=False, default="admin")  # admin | operator | viewer
    is_active = Column(Boolean, nullable=False, default=True)
    job_title = Column(String(120), nullable=True, default="Site Reliability Engineer")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    notification_preference = relationship(
        "NotificationPreference", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    audit_logs = relationship("AuditLog", back_populates="user")


class Server(Base):
    __tablename__ = "servers"

    id = Column(Integer, primary_key=True, index=True)
    server_code = Column(String(32), unique=True, nullable=False, index=True)
    hostname = Column(String(120), unique=True, nullable=False, index=True)
    ip_address = Column(String(64), nullable=False, index=True)
    os_name = Column(String(120), nullable=False, default="Ubuntu 24.04 LTS")
    environment = Column(String(32), nullable=False, default="production", index=True)  # development | staging | production
    region = Column(String(64), nullable=False, default="us-east-1")
    role = Column(String(64), nullable=False, default="application")
    cpu_cores = Column(Integer, nullable=False, default=8)
    memory_gb = Column(Float, nullable=False, default=32.0)
    disk_gb = Column(Float, nullable=False, default=250.0)
    cpu_usage = Column(Float, nullable=False, default=0.0)
    ram_usage = Column(Float, nullable=False, default=0.0)
    disk_usage = Column(Float, nullable=False, default=0.0)
    network_in_mbps = Column(Float, nullable=False, default=0.0)
    network_out_mbps = Column(Float, nullable=False, default=0.0)
    uptime_seconds = Column(Integer, nullable=False, default=0)
    status = Column(String(24), nullable=False, default="healthy", index=True)  # healthy | warning | critical | offline
    prometheus_instance = Column(String(128), nullable=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    last_health_check = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    metrics = relationship("InfrastructureMetric", back_populates="server", cascade="all, delete-orphan")
    incidents = relationship("Incident", back_populates="server")

    __table_args__ = (
        Index("ix_servers_env_status", "environment", "status"),
    )


class InfrastructureMetric(Base):
    __tablename__ = "infrastructure_metrics"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, ForeignKey("servers.id", ondelete="CASCADE"), nullable=False, index=True)
    cpu_usage = Column(Float, nullable=False)
    ram_usage = Column(Float, nullable=False)
    disk_usage = Column(Float, nullable=False)
    network_in_mbps = Column(Float, nullable=False, default=0.0)
    network_out_mbps = Column(Float, nullable=False, default=0.0)
    disk_io_mbps = Column(Float, nullable=False, default=0.0)
    active_containers = Column(Integer, nullable=False, default=0)
    source = Column(String(32), nullable=False, default="demo")  # prometheus | demo
    is_demo = Column(Boolean, nullable=False, default=True)
    recorded_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    server = relationship("Server", back_populates="metrics")

    __table_args__ = (
        Index("ix_metrics_server_recorded", "server_id", "recorded_at"),
    )


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)
    incident_code = Column(String(32), unique=True, nullable=False, index=True)
    server_id = Column(Integer, ForeignKey("servers.id", ondelete="SET NULL"), nullable=True, index=True)
    server_name = Column(String(120), nullable=False)
    target_resource = Column(String(120), nullable=True)  # e.g., container or pod name
    category = Column(String(64), nullable=False, index=True)
    severity = Column(String(24), nullable=False, index=True)  # critical | high | medium | low
    status = Column(String(32), nullable=False, default="detected", index=True)  # detected | investigating | recovery_initiated | resolved | closed
    description = Column(Text, nullable=False)
    root_cause = Column(Text, nullable=True)
    recovery_action = Column(String(255), nullable=True)
    recovery_status = Column(String(32), nullable=False, default="pending")  # pending | running | succeeded | failed | skipped
    environment = Column(String(32), nullable=False, default="production", index=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    detected_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    acknowledged_by = Column(String(120), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    resolution_seconds = Column(Integer, nullable=True)

    server = relationship("Server", back_populates="incidents")
    recoveries = relationship("RecoveryHistory", back_populates="incident")


class AutomationPlaybook(Base):
    __tablename__ = "automation_playbooks"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(80), unique=True, nullable=False, index=True)
    name = Column(String(140), nullable=False)
    description = Column(Text, nullable=False)
    playbook_file = Column(String(255), nullable=False)
    category = Column(String(64), nullable=False)
    risk_level = Column(String(24), nullable=False, default="low")  # low | medium | high
    requires_confirmation = Column(Boolean, nullable=False, default=False)
    allowed_environments = Column(JSON, nullable=False, default=list)
    last_executed_at = Column(DateTime(timezone=True), nullable=True)
    last_status = Column(String(32), nullable=True)
    last_duration_seconds = Column(Float, nullable=True)
    is_enabled = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    executions = relationship("AutomationExecution", back_populates="playbook", cascade="all, delete-orphan")


class AutomationExecution(Base):
    __tablename__ = "automation_executions"

    id = Column(Integer, primary_key=True, index=True)
    execution_code = Column(String(32), unique=True, nullable=False, index=True)
    playbook_id = Column(Integer, ForeignKey("automation_playbooks.id", ondelete="CASCADE"), nullable=False, index=True)
    playbook_name = Column(String(140), nullable=False)
    target_server = Column(String(120), nullable=False)
    triggered_by = Column(String(120), nullable=False)
    trigger_source = Column(String(32), nullable=False, default="manual")  # manual | self_healing | alertmanager
    execution_mode = Column(String(24), nullable=False, default="simulated")  # live | simulated
    status = Column(String(32), nullable=False, default="running", index=True)  # running | success | failed
    duration_seconds = Column(Float, nullable=True)
    logs = Column(Text, nullable=False, default="")
    started_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    playbook = relationship("AutomationPlaybook", back_populates="executions")


class RecoveryPolicy(Base):
    __tablename__ = "recovery_policies"

    id = Column(Integer, primary_key=True, index=True)
    policy_key = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(140), nullable=False)
    trigger_category = Column(String(64), nullable=False)
    severity_threshold = Column(String(24), nullable=False, default="high")
    action_type = Column(String(32), nullable=False)  # ansible | docker | kubernetes
    action_target = Column(String(140), nullable=False)
    auto_execute = Column(Boolean, nullable=False, default=True)
    max_retries = Column(Integer, nullable=False, default=3)
    cooldown_seconds = Column(Integer, nullable=False, default=300)
    is_enabled = Column(Boolean, nullable=False, default=True)
    last_triggered_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class RecoveryHistory(Base):
    __tablename__ = "recovery_history"

    id = Column(Integer, primary_key=True, index=True)
    recovery_code = Column(String(32), unique=True, nullable=False, index=True)
    incident_id = Column(Integer, ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True, index=True)
    server_name = Column(String(120), nullable=False)
    trigger_source = Column(String(64), nullable=False)  # prometheus_alert | threshold_monitor | manual | demo_simulation
    policy_name = Column(String(140), nullable=False)
    mechanism = Column(String(32), nullable=False)  # ansible | docker | kubernetes | simulated
    action_taken = Column(String(255), nullable=False)
    retry_attempt = Column(Integer, nullable=False, default=1)
    status = Column(String(32), nullable=False, index=True)  # initiated | verifying | succeeded | failed | blocked
    verification_result = Column(Text, nullable=True)
    logs = Column(Text, nullable=False, default="")
    is_demo = Column(Boolean, nullable=False, default=False)
    started_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    duration_seconds = Column(Float, nullable=True)

    incident = relationship("Incident", back_populates="recoveries")


class MonitoringThreshold(Base):
    __tablename__ = "monitoring_thresholds"

    id = Column(Integer, primary_key=True, index=True)
    metric_name = Column(String(64), unique=True, nullable=False, index=True)  # cpu | memory | disk | network
    warning_threshold = Column(Float, nullable=False)
    critical_threshold = Column(Float, nullable=False)
    unit = Column(String(16), nullable=False, default="%")
    updated_by = Column(String(120), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class DeploymentHistory(Base):
    __tablename__ = "deployment_history"

    id = Column(Integer, primary_key=True, index=True)
    pipeline_name = Column(String(120), nullable=False, index=True)
    build_number = Column(Integer, nullable=False)
    branch = Column(String(80), nullable=False, default="main")
    commit_sha = Column(String(40), nullable=True)
    triggered_by = Column(String(120), nullable=False)
    build_status = Column(String(32), nullable=False, index=True)  # running | success | failed | aborted
    deployment_status = Column(String(32), nullable=False, default="deployed")
    environment = Column(String(32), nullable=False, default="staging")
    duration_seconds = Column(Float, nullable=False, default=0.0)
    logs = Column(Text, nullable=False, default="")
    is_demo = Column(Boolean, nullable=False, default=False)
    executed_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_email = Column(String(255), nullable=False)
    action = Column(String(120), nullable=False, index=True)
    resource_type = Column(String(64), nullable=False)
    resource_id = Column(String(64), nullable=True)
    details = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="success")
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    user = relationship("User", back_populates="audit_logs")


class NotificationPreference(Base):
    __tablename__ = "notification_preferences"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    email_alerts = Column(Boolean, nullable=False, default=True)
    in_app_alerts = Column(Boolean, nullable=False, default=True)
    critical_only = Column(Boolean, nullable=False, default=False)
    notify_recovery_events = Column(Boolean, nullable=False, default=True)
    notify_deployments = Column(Boolean, nullable=False, default=True)
    slack_webhook_configured = Column(Boolean, nullable=False, default=False)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="notification_preference")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    severity = Column(String(24), nullable=False, default="info", index=True)  # info | warning | critical | success
    category = Column(String(64), nullable=False, default="system")
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)


class IntegrationConfig(Base):
    __tablename__ = "integration_configs"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(64), unique=True, nullable=False, index=True)  # prometheus | grafana | ansible | docker | kubernetes | jenkins | self_healing
    display_name = Column(String(120), nullable=False)
    endpoint_url = Column(String(255), nullable=True)
    is_enabled = Column(Boolean, nullable=False, default=True)
    config_json = Column(JSON, nullable=False, default=dict)  # Never stores secrets/passwords/tokens
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class SystemLog(Base):
    __tablename__ = "system_logs"

    id = Column(Integer, primary_key=True, index=True)
    source = Column(String(64), nullable=False, index=True)  # prometheus | ansible | kubernetes | docker | jenkins | self-healing | api
    server_name = Column(String(120), nullable=False, index=True)
    component = Column(String(80), nullable=False)
    severity = Column(String(24), nullable=False, index=True)  # info | warning | error | critical
    message = Column(Text, nullable=False)
    metadata_json = Column(JSON, nullable=False, default=dict)
    is_demo = Column(Boolean, nullable=False, default=False)
    timestamp = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
