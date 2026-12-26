import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.models.models import Incident, Server, User
from app.schemas.schemas import IncidentCreateRequest, IncidentResponse, IncidentUpdateRequest
from app.services.audit_service import append_system_log, create_notification, record_audit

router = APIRouter(prefix="/api/incidents", tags=["Incident Management"])


@router.get("", response_model=List[IncidentResponse])
def list_incidents(
    severity: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    environment: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Incident)
    if severity and severity != "all":
        q = q.filter(Incident.severity == severity)
    if status_filter and status_filter != "all":
        q = q.filter(Incident.status == status_filter)
    if environment and environment != "all":
        q = q.filter(Incident.environment == environment)
    return q.order_by(Incident.detected_at.desc()).all()


@router.post("", response_model=IncidentResponse, status_code=status.HTTP_201_CREATED)
def create_incident(
    payload: IncidentCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    server = None
    if payload.server_id:
        server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server:
        server = db.query(Server).filter(Server.hostname == payload.server_name).first()

    incident = Incident(
        incident_code=f"INC-{uuid.uuid4().hex[:5].upper()}",
        server_id=server.id if server else None,
        server_name=payload.server_name,
        target_resource=payload.target_resource,
        category=payload.category,
        severity=payload.severity,
        status="detected",
        description=payload.description,
        root_cause=payload.root_cause,
        environment=payload.environment,
        is_demo=server.is_demo if server else False,
    )
    db.add(incident)
    db.flush()

    create_notification(
        db,
        title=f"New {payload.severity.upper()} Incident: {payload.server_name}",
        message=payload.description,
        severity="critical" if payload.severity in ("critical", "high") else "warning",
        category="incident",
        is_demo=incident.is_demo,
    )
    append_system_log(
        db,
        source="api",
        server_name=payload.server_name,
        component="incident_manager",
        severity="error" if payload.severity in ("critical", "high") else "warning",
        message=f"Incident {incident.incident_code} created: {payload.description}",
        is_demo=incident.is_demo,
    )
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="incident.create",
        resource_type="incident",
        resource_id=incident.incident_code,
        details=f"Created incident on {payload.server_name} ({payload.category})",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(incident)
    return incident


@router.put("/{incident_id}", response_model=IncidentResponse)
def update_incident(
    incident_id: int,
    payload: IncidentUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found.")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(incident, k, v)

    if data.get("status") in ("resolved", "closed") and not incident.resolved_at:
        now = datetime.now(timezone.utc)
        incident.resolved_at = now
        det = incident.detected_at
        if det.tzinfo is None:
            det = det.replace(tzinfo=timezone.utc)
        incident.resolution_seconds = max(1, int((now - det).total_seconds()))

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="incident.update",
        resource_type="incident",
        resource_id=incident.incident_code,
        details=f"Updated incident fields: {list(data.keys())}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(incident)
    return incident


@router.post("/{incident_id}/acknowledge", response_model=IncidentResponse)
def acknowledge_incident(
    incident_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found.")

    incident.acknowledged_at = datetime.now(timezone.utc)
    incident.acknowledged_by = current_user.email
    if incident.status == "detected":
        incident.status = "investigating"

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="incident.acknowledge",
        resource_type="incident",
        resource_id=incident.incident_code,
        details=f"Acknowledged incident {incident.incident_code}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(incident)
    return incident


@router.post("/{incident_id}/close", response_model=IncidentResponse)
def close_incident(
    incident_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    incident = db.query(Incident).filter(Incident.id == incident_id).first()
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found.")

    now = datetime.now(timezone.utc)
    incident.status = "closed"
    if not incident.resolved_at:
        incident.resolved_at = now
        det = incident.detected_at
        if det.tzinfo is None:
            det = det.replace(tzinfo=timezone.utc)
        incident.resolution_seconds = max(1, int((now - det).total_seconds()))

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="incident.close",
        resource_type="incident",
        resource_id=incident.incident_code,
        details=f"Closed incident {incident.incident_code}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(incident)
    return incident
