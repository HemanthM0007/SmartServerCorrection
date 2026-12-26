from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.session import get_db
from app.integrations.docker_client import DockerIntegrationClient
from app.models.models import (
    AutomationExecution,
    DeploymentHistory,
    Incident,
    InfrastructureMetric,
    IntegrationConfig,
    RecoveryHistory,
    Server,
    User,
)

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/overview")
def get_dashboard_overview(
    environment: Optional[str] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    srv_q = db.query(Server)
    inc_q = db.query(Incident)
    if environment and environment != "all":
        srv_q = srv_q.filter(Server.environment == environment)
        inc_q = inc_q.filter(Incident.environment == environment)

    servers = srv_q.all()
    incidents = inc_q.order_by(Incident.detected_at.desc()).all()

    total_servers = len(servers)
    healthy_servers = sum(1 for s in servers if s.status == "healthy")
    warning_servers = sum(1 for s in servers if s.status == "warning")
    critical_servers = sum(1 for s in servers if s.status == "critical")
    offline_servers = sum(1 for s in servers if s.status == "offline")

    online_servers = [s for s in servers if s.status != "offline"]
    avg_cpu = round(sum(s.cpu_usage for s in online_servers) / len(online_servers), 1) if online_servers else 0.0
    avg_ram = round(sum(s.ram_usage for s in online_servers) / len(online_servers), 1) if online_servers else 0.0

    active_incidents = [i for i in incidents if i.status in ("detected", "investigating", "recovery_initiated")]
    recoveries = db.query(RecoveryHistory).order_by(RecoveryHistory.started_at.desc()).all()
    successful_recoveries = sum(1 for r in recoveries if r.status == "succeeded")

    docker_info = DockerIntegrationClient().list_containers()
    active_containers = sum(1 for c in docker_info.get("containers", []) if c.get("status") == "running")

    # Build time-series aggregation from infrastructure_metrics
    server_ids = [s.id for s in servers]
    timeseries = []
    if server_ids:
        metrics = (
            db.query(InfrastructureMetric)
            .filter(InfrastructureMetric.server_id.in_(server_ids))
            .order_by(InfrastructureMetric.recorded_at.asc())
            .limit(300)
            .all()
        )
        buckets = {}
        for m in metrics:
            key = m.recorded_at.strftime("%H:%M")
            b = buckets.setdefault(key, {"cpu": [], "ram": [], "disk": [], "net": [], "avail": 0, "total": 0})
            b["cpu"].append(m.cpu_usage)
            b["ram"].append(m.ram_usage)
            b["disk"].append(m.disk_usage)
            b["net"].append(m.network_in_mbps + m.network_out_mbps)
            b["total"] += 1
            b["avail"] += 1 if m.cpu_usage >= 0 else 0

        for label, b in list(buckets.items())[-24:]:
            timeseries.append({
                "time": label,
                "cpu": round(sum(b["cpu"]) / len(b["cpu"]), 1),
                "memory": round(sum(b["ram"]) / len(b["ram"]), 1),
                "disk": round(sum(b["disk"]) / len(b["disk"]), 1),
                "network": round(sum(b["net"]) / len(b["net"]), 1),
                "availability": round((healthy_servers / total_servers) * 100, 1) if total_servers else 100.0,
            })

    # Recent automation & recovery activity feed
    executions = db.query(AutomationExecution).order_by(AutomationExecution.started_at.desc()).limit(5).all()
    deployments = db.query(DeploymentHistory).order_by(DeploymentHistory.executed_at.desc()).limit(3).all()

    activity_feed = []
    for r in recoveries[:5]:
        activity_feed.append({
            "id": f"rec-{r.id}",
            "type": "recovery",
            "title": r.action_taken,
            "target": r.server_name,
            "status": r.status,
            "is_demo": r.is_demo,
            "timestamp": r.started_at.isoformat(),
        })
    for e in executions:
        activity_feed.append({
            "id": f"exe-{e.id}",
            "type": "ansible",
            "title": f"Ansible: {e.playbook_name}",
            "target": e.target_server,
            "status": e.status,
            "is_demo": e.execution_mode == "simulated",
            "timestamp": e.started_at.isoformat(),
        })
    for d in deployments:
        activity_feed.append({
            "id": f"dep-{d.id}",
            "type": "jenkins",
            "title": f"Jenkins: {d.pipeline_name} #{d.build_number}",
            "target": d.environment,
            "status": d.build_status,
            "is_demo": d.is_demo,
            "timestamp": d.executed_at.isoformat(),
        })
    activity_feed.sort(key=lambda x: x["timestamp"], reverse=True)

    prom_cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == "prometheus").first()
    mode = (prom_cfg.config_json or {}).get("mode", "demo") if prom_cfg else "demo"

    return {
        "mode": mode,
        "kpis": {
            "total_servers": total_servers,
            "healthy_servers": healthy_servers,
            "warning_servers": warning_servers,
            "critical_servers": critical_servers,
            "offline_servers": offline_servers,
            "active_containers": active_containers,
            "avg_cpu_usage": avg_cpu,
            "avg_memory_usage": avg_ram,
            "active_incidents": len(active_incidents),
            "successful_recoveries": successful_recoveries,
        },
        "health_distribution": [
            {"name": "Healthy", "value": healthy_servers, "color": "#10B981"},
            {"name": "Warning", "value": warning_servers, "color": "#F59E0B"},
            {"name": "Critical", "value": critical_servers, "color": "#EF4444"},
            {"name": "Offline", "value": offline_servers, "color": "#64748B"},
        ],
        "timeseries": timeseries,
        "recent_incidents": [
            {
                "id": i.id,
                "incident_code": i.incident_code,
                "server_name": i.server_name,
                "severity": i.severity,
                "description": i.description,
                "detected_at": i.detected_at.isoformat(),
                "status": i.status,
                "recovery_status": i.recovery_status,
                "is_demo": i.is_demo,
            }
            for i in incidents[:6]
        ],
        "recent_activity": activity_feed[:8],
    }
