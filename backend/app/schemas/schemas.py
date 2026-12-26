from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class OrmBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Authentication ----------
class UserRegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("confirm_password")
    @classmethod
    def passwords_match(cls, v: str, info):
        if "password" in info.data and v != info.data["password"]:
            raise ValueError("Passwords do not match")
        return v


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class UserProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    job_title: Optional[str] = Field(None, max_length=120)
    current_password: Optional[str] = None
    new_password: Optional[str] = Field(None, min_length=8, max_length=128)


class UserResponse(OrmBase):
    id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    job_title: Optional[str] = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ---------- Servers / Infrastructure ----------
class ServerBase(BaseModel):
    hostname: str = Field(..., min_length=2, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    ip_address: str = Field(..., min_length=7, max_length=64)
    os_name: str = Field(default="Ubuntu 24.04 LTS", min_length=2, max_length=120)
    environment: Literal["development", "staging", "production"] = "production"
    region: str = Field(default="us-east-1", min_length=2, max_length=64)
    role: str = Field(default="application", min_length=2, max_length=64)
    cpu_cores: int = Field(default=8, ge=1, le=512)
    memory_gb: float = Field(default=32.0, ge=0.5, le=4096)
    disk_gb: float = Field(default=250.0, ge=10.0, le=100000)
    prometheus_instance: Optional[str] = Field(default=None, max_length=128)


class ServerCreateRequest(ServerBase):
    status: Literal["healthy", "warning", "critical", "offline"] = "healthy"


class ServerUpdateRequest(BaseModel):
    hostname: Optional[str] = Field(None, min_length=2, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    ip_address: Optional[str] = Field(None, min_length=7, max_length=64)
    os_name: Optional[str] = Field(None, min_length=2, max_length=120)
    environment: Optional[Literal["development", "staging", "production"]] = None
    region: Optional[str] = Field(None, min_length=2, max_length=64)
    role: Optional[str] = Field(None, min_length=2, max_length=64)
    cpu_cores: Optional[int] = Field(None, ge=1, le=512)
    memory_gb: Optional[float] = Field(None, ge=0.5, le=4096)
    disk_gb: Optional[float] = Field(None, ge=10.0, le=100000)
    status: Optional[Literal["healthy", "warning", "critical", "offline"]] = None
    prometheus_instance: Optional[str] = Field(None, max_length=128)


class ServerResponse(OrmBase):
    id: int
    server_code: str
    hostname: str
    ip_address: str
    os_name: str
    environment: str
    region: str
    role: str
    cpu_cores: int
    memory_gb: float
    disk_gb: float
    cpu_usage: float
    ram_usage: float
    disk_usage: float
    network_in_mbps: float
    network_out_mbps: float
    uptime_seconds: int
    status: str
    prometheus_instance: Optional[str] = None
    is_demo: bool
    last_health_check: datetime
    created_at: datetime


# ---------- Monitoring & Thresholds ----------
class ThresholdUpdateItem(BaseModel):
    metric_name: Literal["cpu", "memory", "disk", "network"]
    warning_threshold: float = Field(..., ge=1.0, le=99.0)
    critical_threshold: float = Field(..., ge=2.0, le=100.0)

    @field_validator("critical_threshold")
    @classmethod
    def check_critical_gt_warning(cls, v: float, info):
        if "warning_threshold" in info.data and v <= info.data["warning_threshold"]:
            raise ValueError("Critical threshold must be greater than warning threshold")
        return v


class ThresholdResponse(OrmBase):
    id: int
    metric_name: str
    warning_threshold: float
    critical_threshold: float
    unit: str
    updated_by: Optional[str] = None
    updated_at: datetime


class MonitoringModeRequest(BaseModel):
    mode: Literal["live", "demo"]


# ---------- Incidents ----------
class IncidentCreateRequest(BaseModel):
    server_id: Optional[int] = None
    server_name: str = Field(..., min_length=1, max_length=120)
    target_resource: Optional[str] = Field(None, max_length=120)
    category: str = Field(..., min_length=2, max_length=64)
    severity: Literal["critical", "high", "medium", "low"]
    description: str = Field(..., min_length=4, max_length=2000)
    root_cause: Optional[str] = Field(None, max_length=2000)
    environment: Literal["development", "staging", "production"] = "production"


class IncidentUpdateRequest(BaseModel):
    status: Optional[Literal["detected", "investigating", "recovery_initiated", "resolved", "closed"]] = None
    severity: Optional[Literal["critical", "high", "medium", "low"]] = None
    root_cause: Optional[str] = Field(None, max_length=2000)
    recovery_action: Optional[str] = Field(None, max_length=255)


class IncidentResponse(OrmBase):
    id: int
    incident_code: str
    server_id: Optional[int] = None
    server_name: str
    target_resource: Optional[str] = None
    category: str
    severity: str
    status: str
    description: str
    root_cause: Optional[str] = None
    recovery_action: Optional[str] = None
    recovery_status: str
    environment: str
    is_demo: bool
    detected_at: datetime
    acknowledged_at: Optional[datetime] = None
    acknowledged_by: Optional[str] = None
    resolved_at: Optional[datetime] = None
    resolution_seconds: Optional[int] = None


# ---------- Automation ----------
class AutomationPlaybookResponse(OrmBase):
    id: int
    slug: str
    name: str
    description: str
    playbook_file: str
    category: str
    risk_level: str
    requires_confirmation: bool
    allowed_environments: List[str]
    last_executed_at: Optional[datetime] = None
    last_status: Optional[str] = None
    last_duration_seconds: Optional[float] = None
    is_enabled: bool


class AutomationExecuteRequest(BaseModel):
    playbook_slug: str = Field(..., min_length=2, max_length=80, pattern=r"^[a-z0-9_-]+$")
    target_server: str = Field(..., min_length=2, max_length=120, pattern=r"^[a-zA-Z0-9._-]+$")
    confirmed: bool = False
    extra_vars: Optional[Dict[str, str]] = None


class AutomationExecutionResponse(OrmBase):
    id: int
    execution_code: str
    playbook_id: int
    playbook_name: str
    target_server: str
    triggered_by: str
    trigger_source: str
    execution_mode: str
    status: str
    duration_seconds: Optional[float] = None
    logs: str
    started_at: datetime
    completed_at: Optional[datetime] = None


# ---------- Recovery & Self-Healing ----------
class RecoveryPolicyUpdateRequest(BaseModel):
    auto_execute: Optional[bool] = None
    max_retries: Optional[int] = Field(None, ge=1, le=10)
    cooldown_seconds: Optional[int] = Field(None, ge=10, le=86400)
    is_enabled: Optional[bool] = None


class RecoveryPolicyResponse(OrmBase):
    id: int
    policy_key: str
    name: str
    trigger_category: str
    severity_threshold: str
    action_type: str
    action_target: str
    auto_execute: bool
    max_retries: int
    cooldown_seconds: int
    is_enabled: bool
    last_triggered_at: Optional[datetime] = None
    updated_at: datetime


class ManualRecoveryRequest(BaseModel):
    incident_id: Optional[int] = None
    server_name: str = Field(..., min_length=2, max_length=120)
    policy_key: Optional[str] = None
    mechanism: Literal["ansible", "docker", "kubernetes", "simulated"] = "ansible"
    action_target: Optional[str] = Field(None, max_length=120)


class SimulateFailureRequest(BaseModel):
    scenario: Literal["high_cpu", "container_failure", "high_memory", "pod_crash"] = "high_cpu"
    server_name: Optional[str] = None


class RecoveryHistoryResponse(OrmBase):
    id: int
    recovery_code: str
    incident_id: Optional[int] = None
    server_name: str
    trigger_source: str
    policy_name: str
    mechanism: str
    action_taken: str
    retry_attempt: int
    status: str
    verification_result: Optional[str] = None
    logs: str
    is_demo: bool
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_seconds: Optional[float] = None


# ---------- Deployments ----------
class DeploymentTriggerRequest(BaseModel):
    pipeline_name: str = Field(..., min_length=2, max_length=120, pattern=r"^[a-zA-Z0-9._/-]+$")
    branch: str = Field(default="main", min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9._/-]+$")
    environment: Literal["development", "staging", "production"] = "staging"


class DeploymentResponse(OrmBase):
    id: int
    pipeline_name: str
    build_number: int
    branch: str
    commit_sha: Optional[str] = None
    triggered_by: str
    build_status: str
    deployment_status: str
    environment: str
    duration_seconds: float
    logs: str
    is_demo: bool
    executed_at: datetime


# ---------- Integrations & Kubernetes ----------
class IntegrationConfigUpdateRequest(BaseModel):
    endpoint_url: Optional[str] = Field(None, max_length=255)
    is_enabled: Optional[bool] = None
    config_json: Optional[Dict[str, Any]] = None


class K8sScaleRequest(BaseModel):
    namespace: str = Field(default="default", min_length=1, max_length=64)
    replicas: int = Field(..., ge=0, le=50)


# ---------- Notifications & Logs ----------
class NotificationResponse(OrmBase):
    id: int
    title: str
    message: str
    severity: str
    category: str
    is_read: bool
    is_demo: bool
    created_at: datetime


class NotificationPreferenceUpdateRequest(BaseModel):
    email_alerts: Optional[bool] = None
    in_app_alerts: Optional[bool] = None
    critical_only: Optional[bool] = None
    notify_recovery_events: Optional[bool] = None
    notify_deployments: Optional[bool] = None
    slack_webhook_configured: Optional[bool] = None


class NotificationPreferenceResponse(OrmBase):
    email_alerts: bool
    in_app_alerts: bool
    critical_only: bool
    notify_recovery_events: bool
    notify_deployments: bool
    slack_webhook_configured: bool
    updated_at: datetime


class SystemLogResponse(OrmBase):
    id: int
    source: str
    server_name: str
    component: str
    severity: str
    message: str
    metadata_json: Dict[str, Any]
    is_demo: bool
    timestamp: datetime


class AuditLogResponse(OrmBase):
    id: int
    actor_email: str
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    details: str
    status: str
    ip_address: Optional[str] = None
    created_at: datetime


# ---------- Prometheus Webhook ----------
class AlertmanagerAlert(BaseModel):
    status: str = "firing"
    labels: Dict[str, str] = Field(default_factory=dict)
    annotations: Dict[str, str] = Field(default_factory=dict)
    startsAt: Optional[str] = None
    endsAt: Optional[str] = None


class AlertmanagerWebhookPayload(BaseModel):
    receiver: Optional[str] = None
    status: str = "firing"
    alerts: List[AlertmanagerAlert] = Field(default_factory=list)
    commonLabels: Dict[str, str] = Field(default_factory=dict)
    commonAnnotations: Dict[str, str] = Field(default_factory=dict)
