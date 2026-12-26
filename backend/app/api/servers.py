import uuid
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.integrations.docker_client import DockerIntegrationClient
from app.models.models import (
    AutomationExecution,
    Incident,
    InfrastructureMetric,
    RecoveryHistory,
    Server,
    SystemLog,
    User,
)
from app.schemas.schemas import ServerCreateRequest, ServerResponse, ServerUpdateRequest
from app.services.audit_service import record_audit

router = APIRouter(prefix="/api/servers", tags=["Infrastructure Servers"])


@router.get("", response_model=List[ServerResponse])
def list_servers(
    search: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    environment: Optional[str] = Query(default=None),
    sort_by: Optional[str] = Query(default="hostname"),
    sort_dir: Optional[str] = Query(default="asc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Server)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (Server.hostname.ilike(term))
            | (Server.ip_address.ilike(term))
            | (Server.server_code.ilike(term))
            | (Server.os_name.ilike(term))
        )
    if status_filter and status_filter != "all":
        q = q.filter(Server.status == status_filter)
    if environment and environment != "all":
        q = q.filter(Server.environment == environment)

    sort_col_map = {
        "cpu_usage": Server.cpu_usage,
        "ram_usage": Server.ram_usage,
        "disk_usage": Server.disk_usage,
        "hostname": Server.hostname,
        "status": Server.status,
    }
    col = sort_col_map.get(sort_by or "hostname", Server.hostname)
    q = q.order_by(col.desc() if sort_dir == "desc" else col.asc())
    return q.all()


@router.post("", response_model=ServerResponse, status_code=status.HTTP_201_CREATED)
def create_server(
    payload: ServerCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    if db.query(Server).filter(Server.hostname == payload.hostname).first():
        raise HTTPException(status_code=409, detail="A server with this hostname already exists.")

    now = datetime.now(timezone.utc)
    srv = Server(
        server_code=f"SRV-{uuid.uuid4().hex[:4].upper()}",
        hostname=payload.hostname,
        ip_address=payload.ip_address,
        os_name=payload.os_name,
        environment=payload.environment,
        region=payload.region,
        role=payload.role,
        cpu_cores=payload.cpu_cores,
        memory_gb=payload.memory_gb,
        disk_gb=payload.disk_gb,
        cpu_usage=18.5 if payload.status != "offline" else 0.0,
        ram_usage=34.0 if payload.status != "offline" else 0.0,
        disk_usage=22.0,
        network_in_mbps=45.0,
        network_out_mbps=38.0,
        uptime_seconds=3600,
        status=payload.status,
        prometheus_instance=payload.prometheus_instance or f"{payload.ip_address}:9100",
        is_demo=False,
        last_health_check=now,
    )
    db.add(srv)
    db.flush()

    db.add(
        InfrastructureMetric(
            server_id=srv.id,
            cpu_usage=srv.cpu_usage,
            ram_usage=srv.ram_usage,
            disk_usage=srv.disk_usage,
            network_in_mbps=srv.network_in_mbps,
            network_out_mbps=srv.network_out_mbps,
            source="manual_init",
            is_demo=False,
            recorded_at=now,
        )
    )
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="server.create",
        resource_type="server",
        resource_id=srv.server_code,
        details=f"Registered server {srv.hostname} ({srv.ip_address}) in {srv.environment}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(srv)
    return srv


@router.get("/{server_id}", response_model=ServerResponse)
def get_server(
    server_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    srv = db.query(Server).filter(Server.id == server_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Server not found.")
    return srv


@router.get("/{server_id}/details")
def get_server_details(
    server_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    srv = db.query(Server).filter(Server.id == server_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Server not found.")

    metrics = (
        db.query(InfrastructureMetric)
        .filter(InfrastructureMetric.server_id == srv.id)
        .order_by(InfrastructureMetric.recorded_at.desc())
        .limit(30)
        .all()
    )
    metrics = list(reversed(metrics))

    incidents = (
        db.query(Incident)
        .filter(Incident.server_id == srv.id)
        .order_by(Incident.detected_at.desc())
        .limit(10)
        .all()
    )
    logs = (
        db.query(SystemLog)
        .filter(SystemLog.server_name == srv.hostname)
        .order_by(SystemLog.timestamp.desc())
        .limit(20)
        .all()
    )
    automations = (
        db.query(AutomationExecution)
        .filter(AutomationExecution.target_server == srv.hostname)
        .order_by(AutomationExecution.started_at.desc())
        .limit(10)
        .all()
    )
    recoveries = (
        db.query(RecoveryHistory)
        .filter(RecoveryHistory.server_name == srv.hostname)
        .order_by(RecoveryHistory.started_at.desc())
        .limit(10)
        .all()
    )
    containers_res = DockerIntegrationClient().list_containers(force_demo=srv.is_demo)
    server_containers = [
        c for c in containers_res.get("containers", [])
        if c.get("server") == srv.hostname or not srv.is_demo
    ]

    return {
        "server": ServerResponse.model_validate(srv),
        "metrics_history": [
            {
                "time": m.recorded_at.strftime("%H:%M:%S"),
                "cpu_usage": m.cpu_usage,
                "ram_usage": m.ram_usage,
                "disk_usage": m.disk_usage,
                "network_in_mbps": m.network_in_mbps,
                "network_out_mbps": m.network_out_mbps,
                "source": m.source,
                "is_demo": m.is_demo,
            }
            for m in metrics
        ],
        "incidents": incidents,
        "logs": logs,
        "containers": server_containers,
        "automation_history": automations,
        "recovery_history": recoveries,
    }


@router.put("/{server_id}", response_model=ServerResponse)
def update_server(
    server_id: int,
    payload: ServerUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    srv = db.query(Server).filter(Server.id == server_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Server not found.")

    update_data = payload.model_dump(exclude_unset=True)
    if "hostname" in update_data and update_data["hostname"] != srv.hostname:
        if db.query(Server).filter(Server.hostname == update_data["hostname"]).first():
            raise HTTPException(status_code=409, detail="Hostname already exists.")

    for field, val in update_data.items():
        setattr(srv, field, val)
    srv.last_health_check = datetime.now(timezone.utc)

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="server.update",
        resource_type="server",
        resource_id=srv.server_code,
        details=f"Updated server {srv.hostname}: {list(update_data.keys())}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(srv)
    return srv


@router.delete("/{server_id}", status_code=status.HTTP_200_OK)
def delete_server(
    server_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    srv = db.query(Server).filter(Server.id == server_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Server not found.")

    hostname = srv.hostname
    code = srv.server_code
    db.delete(srv)
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="server.delete",
        resource_type="server",
        resource_id=code,
        details=f"Removed server {hostname} from inventory",
        user_id=current_user.id,
    )
    db.commit()
    return {"message": f"Server '{hostname}' removed."}
