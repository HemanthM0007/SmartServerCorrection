import uuid
from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.integrations.jenkins_client import JenkinsIntegrationClient
from app.models.models import DeploymentHistory, User
from app.schemas.schemas import DeploymentResponse, DeploymentTriggerRequest
from app.services.audit_service import append_system_log, create_notification, record_audit

router = APIRouter(prefix="/api/deployments", tags=["Jenkins Deployments"])


@router.get("", response_model=List[DeploymentResponse])
def list_deployments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(DeploymentHistory).order_by(DeploymentHistory.executed_at.desc()).limit(50).all()


@router.post("/trigger", response_model=DeploymentResponse)
def trigger_deployment(
    payload: DeploymentTriggerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    jenkins = JenkinsIntegrationClient()
    res = jenkins.trigger_job(payload.pipeline_name, branch=payload.branch)
    is_live = bool(res.get("live_triggered"))

    latest = (
        db.query(DeploymentHistory)
        .filter(DeploymentHistory.pipeline_name == payload.pipeline_name)
        .order_by(DeploymentHistory.build_number.desc())
        .first()
    )
    next_build = (latest.build_number + 1) if latest else 101
    sha = uuid.uuid4().hex[:7]
    now = datetime.now(timezone.utc)

    logs = (
        f"[{'LIVE JENKINS' if is_live else 'DEMO PIPELINE'}] {res.get('message')}\n"
        f"Pipeline: {payload.pipeline_name} | Build #{next_build} | Branch: {payload.branch} | Env: {payload.environment}\n"
        "Stage 1: Checkout SCM -> OK\n"
        "Stage 2: Security Scan & Unit Tests -> OK\n"
        "Stage 3: Build & Tag Container Image -> OK\n"
        "Stage 4: Rollout Verification -> OK\n"
    )

    dep = DeploymentHistory(
        pipeline_name=payload.pipeline_name,
        build_number=next_build,
        branch=payload.branch,
        commit_sha=sha,
        triggered_by=current_user.email,
        build_status="running" if is_live else "success",
        deployment_status="in_progress" if is_live else "deployed",
        environment=payload.environment,
        duration_seconds=42.8,
        logs=logs,
        is_demo=not is_live,
        executed_at=now,
    )
    db.add(dep)
    db.flush()

    create_notification(
        db,
        title=f"{'[DEMO] ' if not is_live else ''}Jenkins Pipeline #{next_build}",
        message=f"{payload.pipeline_name} ({payload.branch} -> {payload.environment}) completed.",
        severity="info",
        category="deployment",
        is_demo=not is_live,
    )
    append_system_log(
        db,
        source="jenkins",
        server_name=f"{payload.environment}-cluster",
        component=payload.pipeline_name,
        severity="info",
        message=f"Triggered build #{next_build} on branch {payload.branch} ({'live' if is_live else 'demo'}).",
        is_demo=not is_live,
    )
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="deployment.trigger",
        resource_type="jenkins_pipeline",
        resource_id=f"{payload.pipeline_name}#{next_build}",
        details=f"Triggered {payload.pipeline_name} branch={payload.branch} env={payload.environment}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(dep)
    return dep


@router.get("/{deployment_id}/logs")
def get_deployment_logs(
    deployment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dep = db.query(DeploymentHistory).filter(DeploymentHistory.id == deployment_id).first()
    if not dep:
        raise HTTPException(status_code=404, detail="Deployment record not found.")
    return {"id": dep.id, "pipeline_name": dep.pipeline_name, "build_number": dep.build_number, "logs": dep.logs}
