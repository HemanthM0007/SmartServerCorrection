import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.models import Incident, Server
from app.recovery.self_healing_engine import execute_recovery_for_incident
from app.schemas.schemas import AlertmanagerWebhookPayload
from app.services.audit_service import append_system_log, create_notification

router = APIRouter(prefix="/api/webhooks", tags=["Webhooks"])


@router.post("/prometheus", status_code=status.HTTP_202_ACCEPTED)
def receive_prometheus_alert(
    payload: AlertmanagerWebhookPayload,
    db: Session = Depends(get_db),
):
    """
    Alertmanager webhook receiver:
    1. Validates incoming Prometheus alerts
    2. Maps instance/hostname to inventory server
    3. Creates Incident (on firing) or marks resolved (on resolved)
    4. Invokes Self-Healing Engine for firing alerts
    """
    processed = []
    now = datetime.now(timezone.utc)

    for alert in payload.alerts:
        labels = alert.labels or {}
        annotations = alert.annotations or {}
        alert_name = labels.get("alertname", "PrometheusAlert")
        instance = labels.get("instance", "")
        severity = labels.get("severity", "high").lower()
        if severity not in ("critical", "high", "medium", "low"):
            severity = "high"

        hostname = labels.get("hostname") or (instance.split(":")[0] if instance else "unknown-node")
        server = (
            db.query(Server)
            .filter((Server.prometheus_instance == instance) | (Server.hostname == hostname) | (Server.ip_address == hostname))
            .first()
        )
        server_name = server.hostname if server else hostname

        if alert.status == "resolved":
            open_inc = (
                db.query(Incident)
                .filter(
                    Incident.server_name == server_name,
                    Incident.status.in_(["detected", "investigating", "recovery_initiated"]),
                )
                .order_by(Incident.detected_at.desc())
                .first()
            )
            if open_inc:
                open_inc.status = "resolved"
                open_inc.resolved_at = now
                db.commit()
            processed.append({"alert": alert_name, "server": server_name, "action": "resolved"})
            continue

        description = annotations.get("description") or annotations.get("summary") or f"Alertmanager triggered {alert_name} on {server_name}."
        category = labels.get("category") or alert_name

        incident = Incident(
            incident_code=f"INC-{uuid.uuid4().hex[:5].upper()}",
            server_id=server.id if server else None,
            server_name=server_name,
            target_resource=labels.get("container") or labels.get("pod"),
            category=category,
            severity=severity,
            status="detected",
            description=description,
            environment=server.environment if server else labels.get("environment", "production"),
            is_demo=server.is_demo if server else False,
            detected_at=now,
        )
        db.add(incident)
        db.flush()

        create_notification(
            db,
            title=f"Prometheus Alert: {alert_name}",
            message=f"{server_name}: {description}",
            severity="critical" if severity == "critical" else "warning",
            category="monitoring",
            is_demo=incident.is_demo,
        )
        append_system_log(
            db,
            source="prometheus",
            server_name=server_name,
            component="alertmanager_webhook",
            severity="critical" if severity == "critical" else "warning",
            message=f"Received firing alert '{alert_name}': {description}",
            metadata_json=labels,
            is_demo=incident.is_demo,
        )

        rec = execute_recovery_for_incident(
            db=db,
            incident=incident,
            trigger_source="prometheus_alert",
            actor_email="alertmanager-webhook",
        )
        processed.append({
            "alert": alert_name,
            "server": server_name,
            "incident_code": incident.incident_code,
            "recovery_code": rec.recovery_code,
            "recovery_status": rec.status,
        })

    db.commit()
    return {"status": "accepted", "processed_count": len(processed), "results": processed}
