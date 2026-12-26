import csv
import io
from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.session import get_db
from app.models.models import (
    AutomationExecution,
    DeploymentHistory,
    Incident,
    RecoveryHistory,
    Server,
    User,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("/summary")
def get_report_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    servers = db.query(Server).all()
    incidents = db.query(Incident).order_by(Incident.detected_at.desc()).all()
    recoveries = db.query(RecoveryHistory).order_by(RecoveryHistory.started_at.desc()).all()
    executions = db.query(AutomationExecution).order_by(AutomationExecution.started_at.desc()).all()
    deployments = db.query(DeploymentHistory).order_by(DeploymentHistory.executed_at.desc()).all()

    total_srv = len(servers)
    online_srv = sum(1 for s in servers if s.status != "offline")
    availability_pct = round((online_srv / total_srv) * 100, 2) if total_srv else 100.0

    resolved_with_time = [i.resolution_seconds for i in incidents if i.resolution_seconds]
    mttr_seconds = round(sum(resolved_with_time) / len(resolved_with_time), 1) if resolved_with_time else 0.0

    total_rec = len(recoveries)
    succeeded_rec = sum(1 for r in recoveries if r.status == "succeeded")
    recovery_success_pct = round((succeeded_rec / total_rec) * 100, 1) if total_rec else 0.0

    avg_cpu = round(sum(s.cpu_usage for s in servers) / total_srv, 1) if total_srv else 0.0
    avg_ram = round(sum(s.ram_usage for s in servers) / total_srv, 1) if total_srv else 0.0

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "metrics": {
            "infrastructure_availability_pct": availability_pct,
            "total_servers": total_srv,
            "avg_cpu_pct": avg_cpu,
            "avg_memory_pct": avg_ram,
            "incident_count": len(incidents),
            "open_incidents": sum(1 for i in incidents if i.status not in ("resolved", "closed")),
            "mttr_seconds": mttr_seconds,
            "recovery_total": total_rec,
            "recovery_success_pct": recovery_success_pct,
            "automation_executions": len(executions),
            "deployments_count": len(deployments),
        },
        "incidents": [
            {
                "incident_code": i.incident_code,
                "server_name": i.server_name,
                "category": i.category,
                "severity": i.severity,
                "status": i.status,
                "resolution_seconds": i.resolution_seconds,
                "detected_at": i.detected_at.isoformat(),
                "is_demo": i.is_demo,
            }
            for i in incidents[:20]
        ],
        "automations": [
            {
                "execution_code": e.execution_code,
                "playbook_name": e.playbook_name,
                "target_server": e.target_server,
                "status": e.status,
                "duration_seconds": e.duration_seconds,
                "started_at": e.started_at.isoformat(),
            }
            for e in executions[:20]
        ],
        "deployments": [
            {
                "pipeline_name": d.pipeline_name,
                "build_number": d.build_number,
                "branch": d.branch,
                "environment": d.environment,
                "build_status": d.build_status,
                "duration_seconds": d.duration_seconds,
                "executed_at": d.executed_at.isoformat(),
            }
            for d in deployments[:20]
        ],
    }


@router.get("/export")
def export_report_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Section", "Identifier", "Server/Target", "Category/Pipeline", "Severity/Env", "Status", "Duration_Sec", "Timestamp", "Is_Demo"])

    for i in db.query(Incident).order_by(Incident.detected_at.desc()).all():
        writer.writerow([
            "Incident",
            i.incident_code,
            i.server_name,
            i.category,
            i.severity,
            i.status,
            i.resolution_seconds or "",
            i.detected_at.isoformat(),
            i.is_demo,
        ])
    for r in db.query(RecoveryHistory).order_by(RecoveryHistory.started_at.desc()).all():
        writer.writerow([
            "Recovery",
            r.recovery_code,
            r.server_name,
            r.policy_name,
            r.mechanism,
            r.status,
            r.duration_seconds or "",
            r.started_at.isoformat(),
            r.is_demo,
        ])
    for e in db.query(AutomationExecution).order_by(AutomationExecution.started_at.desc()).all():
        writer.writerow([
            "Automation",
            e.execution_code,
            e.target_server,
            e.playbook_name,
            e.execution_mode,
            e.status,
            e.duration_seconds or "",
            e.started_at.isoformat(),
            e.execution_mode == "simulated",
        ])
    for d in db.query(DeploymentHistory).order_by(DeploymentHistory.executed_at.desc()).all():
        writer.writerow([
            "Deployment",
            f"#{d.build_number}",
            d.environment,
            d.pipeline_name,
            d.branch,
            d.build_status,
            d.duration_seconds,
            d.executed_at.isoformat(),
            d.is_demo,
        ])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=autoheal-infrastructure-report.csv"},
    )
