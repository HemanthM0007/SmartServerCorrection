import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.models.models import Incident, IntegrationConfig, RecoveryHistory, RecoveryPolicy, Server, User
from app.recovery.self_healing_engine import (
    execute_recovery_for_incident,
    simulate_demo_failure_and_recover,
)
from app.schemas.schemas import (
    IncidentResponse,
    ManualRecoveryRequest,
    RecoveryHistoryResponse,
    RecoveryPolicyResponse,
    RecoveryPolicyUpdateRequest,
    ServerResponse,
    SimulateFailureRequest,
)
from app.services.audit_service import record_audit

router = APIRouter(prefix="/api/recovery", tags=["Self-Healing Engine"])


@router.get("/history", response_model=List[RecoveryHistoryResponse])
def get_recovery_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(RecoveryHistory).order_by(RecoveryHistory.started_at.desc()).limit(100).all()


@router.get("/policies", response_model=List[RecoveryPolicyResponse])
def list_recovery_policies(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(RecoveryPolicy).order_by(RecoveryPolicy.id.asc()).all()


@router.put("/policies/{policy_id}", response_model=RecoveryPolicyResponse)
def update_recovery_policy(
    policy_id: int,
    payload: RecoveryPolicyUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    policy = db.query(RecoveryPolicy).filter(RecoveryPolicy.id == policy_id).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Recovery policy not found.")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(policy, k, v)

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="recovery.policy.update",
        resource_type="recovery_policy",
        resource_id=policy.policy_key,
        details=f"Updated recovery policy '{policy.name}': {data}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(policy)
    return policy


@router.get("/settings")
def get_self_healing_engine_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == "self_healing").first()
    data = cfg.config_json if cfg else {}
    return {
        "enabled": cfg.is_enabled if cfg else True,
        "auto_mode": data.get("auto_mode", True),
        "cooldown_seconds": data.get("cooldown_seconds", 300),
        "max_retries": data.get("max_retries", 3),
    }


@router.put("/settings")
def update_self_healing_engine_settings(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == "self_healing").first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Self-healing config missing.")
    if "enabled" in payload:
        cfg.is_enabled = bool(payload["enabled"])
    data = dict(cfg.config_json or {})
    for key in ("auto_mode", "cooldown_seconds", "max_retries"):
        if key in payload:
            data[key] = payload[key]
    cfg.config_json = data
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="recovery.settings.update",
        resource_type="integration",
        resource_id="self_healing",
        details=f"Updated self-healing engine settings: enabled={cfg.is_enabled}, config={data}",
        user_id=current_user.id,
    )
    db.commit()
    return {
        "enabled": cfg.is_enabled,
        "auto_mode": data.get("auto_mode", True),
        "cooldown_seconds": data.get("cooldown_seconds", 300),
        "max_retries": data.get("max_retries", 3),
    }


@router.post("/manual", response_model=RecoveryHistoryResponse)
def trigger_manual_recovery(
    payload: ManualRecoveryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    incident = None
    if payload.incident_id:
        incident = db.query(Incident).filter(Incident.id == payload.incident_id).first()

    if not incident:
        server = db.query(Server).filter(Server.hostname == payload.server_name).first()
        if not server:
            raise HTTPException(status_code=404, detail=f"Server '{payload.server_name}' not found.")
        incident = Incident(
            incident_code=f"INC-{uuid.uuid4().hex[:5].upper()}",
            server_id=server.id,
            server_name=server.hostname,
            category="Manual Recovery Request",
            severity="medium",
            status="investigating",
            description=f"Operator-initiated recovery on {server.hostname}.",
            environment=server.environment,
            is_demo=server.is_demo,
        )
        db.add(incident)
        db.flush()

    rec = execute_recovery_for_incident(
        db=db,
        incident=incident,
        trigger_source="manual",
        actor_email=current_user.email,
        manual_override=True,
        requested_mechanism=payload.mechanism,
        requested_target=payload.action_target,
        user_id=current_user.id,
    )
    return rec


@router.post("/simulate-failure")
def simulate_infrastructure_failure(
    payload: SimulateFailureRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    try:
        res = simulate_demo_failure_and_recover(
            db=db,
            scenario=payload.scenario,
            actor_email=current_user.email,
            server_name=payload.server_name,
            user_id=current_user.id,
        )
        return {
            "simulated": True,
            "notice": res["notice"],
            "scenario": res["scenario"],
            "incident": IncidentResponse.model_validate(res["incident"]),
            "recovery": RecoveryHistoryResponse.model_validate(res["recovery"]),
            "server_after": ServerResponse.model_validate(res["server_after"]),
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
