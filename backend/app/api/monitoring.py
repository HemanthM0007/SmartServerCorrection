from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.models.models import (
    InfrastructureMetric,
    IntegrationConfig,
    MonitoringThreshold,
    Server,
    User,
)
from app.monitoring.demo_simulator import advance_demo_metrics, compute_status_from_thresholds
from app.monitoring.prometheus_client import PrometheusClient
from app.schemas.schemas import MonitoringModeRequest, ThresholdResponse, ThresholdUpdateItem
from app.services.audit_service import record_audit

router = APIRouter(prefix="/api/monitoring", tags=["Live Monitoring"])


def _get_mode(db: Session) -> str:
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == "prometheus").first()
    if cfg and cfg.config_json:
        return cfg.config_json.get("mode", "demo")
    return "demo"


@router.get("/health")
def monitoring_health(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    prom = PrometheusClient()
    prom_status = prom.check_health()
    mode = _get_mode(db)
    return {
        "mode": mode,
        "prometheus": prom_status,
        "node_exporter_expected_port": 9100,
        "cadvisor_expected_port": 8080,
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/mode")
def set_monitoring_mode(
    payload: MonitoringModeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == "prometheus").first()
    if cfg:
        data = dict(cfg.config_json or {})
        data["mode"] = payload.mode
        cfg.config_json = data
        record_audit(
            db=db,
            actor_email=current_user.email,
            action="monitoring.mode.change",
            resource_type="integration",
            resource_id="prometheus",
            details=f"Switched monitoring mode to {payload.mode}",
            user_id=current_user.id,
        )
        db.commit()
    return {"mode": payload.mode}


@router.get("/metrics")
def get_live_or_demo_metrics(
    environment: Optional[str] = Query(default="all"),
    advance: bool = Query(default=True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    mode = _get_mode(db)
    prom = PrometheusClient()
    prom_health = prom.check_health()

    if mode == "live" and prom_health.get("connected"):
        host_metrics = prom.fetch_live_host_metrics()
        containers = prom.fetch_live_container_metrics()
        thresholds = {t.metric_name: t for t in db.query(MonitoringThreshold).all()}
        now = datetime.now(timezone.utc)

        # Auto-register unmapped live Prometheus Node Exporter targets as real servers (is_demo=False)
        for inst in host_metrics.keys():
            existing_srv = db.query(Server).filter(Server.prometheus_instance == inst).first()
            if not existing_srv:
                host_alias = "autoheal-control-plane" if inst.startswith("node-exporter") else inst.split(":")[0]
                if not db.query(Server).filter(Server.hostname == host_alias).first():
                    import uuid
                    db.add(
                        Server(
                            server_code=f"LIVE-{uuid.uuid4().hex[:4].upper()}",
                            hostname=host_alias,
                            ip_address=inst.split(":")[0],
                            os_name="Linux (Prometheus Node Exporter)",
                            environment="production",
                            region="local-docker",
                            role="control-plane",
                            cpu_cores=8,
                            memory_gb=16.0,
                            disk_gb=250.0,
                            prometheus_instance=inst,
                            status="healthy",
                            is_demo=False,
                            last_health_check=now,
                        )
                    )
                    db.flush()

        servers = db.query(Server).filter(Server.is_demo.is_(False))
        if environment and environment != "all":
            servers = servers.filter(Server.environment == environment)
        server_list = servers.all()

        live_snapshots = []
        for srv in server_list:
            inst = srv.prometheus_instance or ""
            m = host_metrics.get(inst)
            if m:
                srv.cpu_usage = m.get("cpu_usage", srv.cpu_usage)
                srv.ram_usage = m.get("ram_usage", srv.ram_usage)
                srv.disk_usage = m.get("disk_usage", srv.disk_usage)
                srv.network_in_mbps = m.get("network_in_mbps", srv.network_in_mbps)
                srv.network_out_mbps = m.get("network_out_mbps", srv.network_out_mbps)
                srv.status = compute_status_from_thresholds(
                    srv.cpu_usage, srv.ram_usage, srv.disk_usage, thresholds, "healthy"
                )
                srv.last_health_check = now
                db.add(
                    InfrastructureMetric(
                        server_id=srv.id,
                        cpu_usage=srv.cpu_usage,
                        ram_usage=srv.ram_usage,
                        disk_usage=srv.disk_usage,
                        network_in_mbps=srv.network_in_mbps,
                        network_out_mbps=srv.network_out_mbps,
                        source="prometheus",
                        is_demo=False,
                        recorded_at=now,
                    )
                )
                live_snapshots.append({
                    "server_id": srv.id,
                    "hostname": srv.hostname,
                    "environment": srv.environment,
                    "cpu_usage": srv.cpu_usage,
                    "ram_usage": srv.ram_usage,
                    "disk_usage": srv.disk_usage,
                    "network_in_mbps": srv.network_in_mbps,
                    "network_out_mbps": srv.network_out_mbps,
                    "status": srv.status,
                    "is_demo": False,
                    "source": "prometheus",
                })
        db.commit()

        # Also return raw Prometheus targets if not yet mapped to inventory
        unmapped = [
            {"instance": k, **v, "source": "prometheus", "is_demo": False}
            for k, v in host_metrics.items()
        ]
        return {
            "mode": "live",
            "prometheus_connected": True,
            "is_demo_data": False,
            "servers": live_snapshots,
            "prometheus_instances": unmapped,
            "containers": containers,
            "timestamp": now.isoformat(),
        }

    # Demo mode or Prometheus unreachable fallback (explicitly labeled as Demo)
    snapshots = advance_demo_metrics(db, environment=environment or "all") if advance else []
    if not snapshots:
        q = db.query(Server)
        if environment and environment != "all":
            q = q.filter(Server.environment == environment)
        snapshots = [
            {
                "server_id": s.id,
                "hostname": s.hostname,
                "environment": s.environment,
                "cpu_usage": s.cpu_usage,
                "ram_usage": s.ram_usage,
                "disk_usage": s.disk_usage,
                "network_in_mbps": s.network_in_mbps,
                "network_out_mbps": s.network_out_mbps,
                "status": s.status,
                "is_demo": True,
                "source": "demo",
            }
            for s in q.all()
        ]

    from app.integrations.docker_client import DEMO_CONTAINERS
    return {
        "mode": "demo",
        "prometheus_connected": prom_health.get("connected", False),
        "is_demo_data": True,
        "notice": (
            "Displaying simulated telemetry in Demo Mode."
            if mode == "demo"
            else "Prometheus server is unreachable; displaying clearly labeled Demo Mode telemetry."
        ),
        "servers": snapshots,
        "prometheus_instances": [],
        "containers": [
            {
                "name": c["name"],
                "cpu_percent": c["cpu_percent"],
                "memory_mb": c["memory_mb"],
                "status": c["status"],
                "is_demo": True,
            }
            for c in DEMO_CONTAINERS
        ],
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/history")
def get_monitoring_history(
    server_id: Optional[int] = Query(default=None),
    limit: int = Query(default=40, ge=5, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(InfrastructureMetric)
    if server_id:
        q = q.filter(InfrastructureMetric.server_id == server_id)
    rows = q.order_by(InfrastructureMetric.recorded_at.desc()).limit(limit).all()
    rows = list(reversed(rows))

    if server_id:
        return [
            {
                "time": r.recorded_at.strftime("%H:%M:%S"),
                "cpu_usage": r.cpu_usage,
                "ram_usage": r.ram_usage,
                "disk_usage": r.disk_usage,
                "network_in_mbps": r.network_in_mbps,
                "network_out_mbps": r.network_out_mbps,
                "disk_io_mbps": r.disk_io_mbps,
                "source": r.source,
                "is_demo": r.is_demo,
            }
            for r in rows
        ]

    buckets = {}
    for r in rows:
        key = r.recorded_at.strftime("%H:%M:%S")
        b = buckets.setdefault(key, {"cpu": [], "ram": [], "disk": [], "net_in": [], "net_out": [], "disk_io": [], "is_demo": r.is_demo})
        b["cpu"].append(r.cpu_usage)
        b["ram"].append(r.ram_usage)
        b["disk"].append(r.disk_usage)
        b["net_in"].append(r.network_in_mbps)
        b["net_out"].append(r.network_out_mbps)
        b["disk_io"].append(r.disk_io_mbps)

    return [
        {
            "time": k,
            "cpu_usage": round(sum(v["cpu"]) / len(v["cpu"]), 2),
            "ram_usage": round(sum(v["ram"]) / len(v["ram"]), 2),
            "disk_usage": round(sum(v["disk"]) / len(v["disk"]), 2),
            "network_in_mbps": round(sum(v["net_in"]) / len(v["net_in"]), 2),
            "network_out_mbps": round(sum(v["net_out"]) / len(v["net_out"]), 2),
            "disk_io_mbps": round(sum(v["disk_io"]) / len(v["disk_io"]), 2),
            "is_demo": v["is_demo"],
        }
        for k, v in list(buckets.items())[-30:]
    ]


@router.get("/thresholds", response_model=List[ThresholdResponse])
def get_thresholds(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(MonitoringThreshold).order_by(MonitoringThreshold.id.asc()).all()


@router.put("/thresholds", response_model=List[ThresholdResponse])
def update_thresholds(
    items: List[ThresholdUpdateItem],
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    for item in items:
        row = (
            db.query(MonitoringThreshold)
            .filter(MonitoringThreshold.metric_name == item.metric_name)
            .first()
        )
        if row:
            row.warning_threshold = item.warning_threshold
            row.critical_threshold = item.critical_threshold
            row.updated_by = current_user.email
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="monitoring.thresholds.update",
        resource_type="monitoring_threshold",
        details=f"Updated thresholds for {[i.metric_name for i in items]}",
        user_id=current_user.id,
    )
    db.commit()
    return db.query(MonitoringThreshold).order_by(MonitoringThreshold.id.asc()).all()
