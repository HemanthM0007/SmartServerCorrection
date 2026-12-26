from typing import Optional
from sqlalchemy.orm import Session

from app.models.models import AuditLog, Notification, SystemLog


def record_audit(
    db: Session,
    actor_email: str,
    action: str,
    resource_type: str,
    details: str,
    resource_id: Optional[str] = None,
    user_id: Optional[int] = None,
    status: str = "success",
    ip_address: Optional[str] = None,
) -> AuditLog:
    entry = AuditLog(
        user_id=user_id,
        actor_email=actor_email,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details=details,
        status=status,
        ip_address=ip_address,
    )
    db.add(entry)
    db.flush()
    return entry


def create_notification(
    db: Session,
    title: str,
    message: str,
    severity: str = "info",
    category: str = "system",
    is_demo: bool = False,
) -> Notification:
    notif = Notification(
        title=title,
        message=message,
        severity=severity,
        category=category,
        is_demo=is_demo,
    )
    db.add(notif)
    db.flush()
    return notif


def append_system_log(
    db: Session,
    source: str,
    server_name: str,
    component: str,
    severity: str,
    message: str,
    metadata_json: Optional[dict] = None,
    is_demo: bool = False,
) -> SystemLog:
    log = SystemLog(
        source=source,
        server_name=server_name,
        component=component,
        severity=severity,
        message=message,
        metadata_json=metadata_json or {},
        is_demo=is_demo,
    )
    db.add(log)
    db.flush()
    return log
