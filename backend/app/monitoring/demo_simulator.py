import math
import time
from datetime import datetime, timezone
from typing import Dict, List
from sqlalchemy.orm import Session

from app.models.models import InfrastructureMetric, MonitoringThreshold, Server


def compute_status_from_thresholds(
    cpu: float,
    ram: float,
    disk: float,
    thresholds: Dict[str, MonitoringThreshold],
    current_status: str,
) -> str:
    if current_status == "offline":
        return "offline"
    cpu_t = thresholds.get("cpu")
    mem_t = thresholds.get("memory")
    disk_t = thresholds.get("disk")

    if (
        (cpu_t and cpu >= cpu_t.critical_threshold)
        or (mem_t and ram >= mem_t.critical_threshold)
        or (disk_t and disk >= disk_t.critical_threshold)
    ):
        return "critical"
    if (
        (cpu_t and cpu >= cpu_t.warning_threshold)
        or (mem_t and ram >= mem_t.warning_threshold)
        or (disk_t and disk >= disk_t.warning_threshold)
    ):
        return "warning"
    return "healthy"


def advance_demo_metrics(db: Session, environment: str = "all") -> List[dict]:
    """
    Generate smooth, deterministic-plus-periodic simulated metrics for Demo Mode.
    Only operates on servers marked is_demo=True and clearly labels every record is_demo=True.
    """
    query = db.query(Server).filter(Server.is_demo.is_(True))
    if environment != "all":
        query = query.filter(Server.environment == environment)
    servers = query.all()

    thresholds = {t.metric_name: t for t in db.query(MonitoringThreshold).all()}
    now = datetime.now(timezone.utc)
    t_phase = time.time() / 18.0
    snapshots = []

    for srv in servers:
        if srv.status == "offline":
            snapshots.append({
                "server_id": srv.id,
                "hostname": srv.hostname,
                "environment": srv.environment,
                "cpu_usage": 0.0,
                "ram_usage": 0.0,
                "disk_usage": srv.disk_usage,
                "network_in_mbps": 0.0,
                "network_out_mbps": 0.0,
                "status": "offline",
                "is_demo": True,
                "source": "demo",
            })
            continue

        # Gentle sinusoidal drift around current baseline, keeping active simulated spikes visible until healed
        drift = math.sin(t_phase + srv.id * 1.1) * 2.8 + math.cos(t_phase * 0.6 + srv.id) * 1.4
        if srv.cpu_usage >= 88.0:
            # Keep active simulated spike high until recovery resolves it
            new_cpu = round(max(87.0, min(98.5, srv.cpu_usage + drift * 0.3)), 2)
        else:
            new_cpu = round(max(6.0, min(84.0, srv.cpu_usage + drift * 0.45)), 2)

        if srv.ram_usage >= 90.0:
            new_ram = round(max(89.0, min(98.0, srv.ram_usage + drift * 0.2)), 2)
        else:
            new_ram = round(max(12.0, min(86.0, srv.ram_usage + drift * 0.25)), 2)

        new_disk = round(max(8.0, min(96.0, srv.disk_usage + (0.01 if drift > 0 else -0.005))), 2)
        net_in = round(max(12.0, srv.network_in_mbps + drift * 5.2), 2)
        net_out = round(max(10.0, srv.network_out_mbps + drift * 4.4), 2)

        srv.cpu_usage = new_cpu
        srv.ram_usage = new_ram
        srv.disk_usage = new_disk
        srv.network_in_mbps = net_in
        srv.network_out_mbps = net_out
        srv.uptime_seconds += 5
        srv.last_health_check = now
        srv.status = compute_status_from_thresholds(new_cpu, new_ram, new_disk, thresholds, srv.status)

        metric_row = InfrastructureMetric(
            server_id=srv.id,
            cpu_usage=new_cpu,
            ram_usage=new_ram,
            disk_usage=new_disk,
            network_in_mbps=net_in,
            network_out_mbps=net_out,
            disk_io_mbps=round(18.0 + abs(drift) * 4.2, 2),
            active_containers=6 + (srv.id % 5),
            source="demo",
            is_demo=True,
            recorded_at=now,
        )
        db.add(metric_row)
        snapshots.append({
            "server_id": srv.id,
            "hostname": srv.hostname,
            "environment": srv.environment,
            "cpu_usage": new_cpu,
            "ram_usage": new_ram,
            "disk_usage": new_disk,
            "network_in_mbps": net_in,
            "network_out_mbps": net_out,
            "status": srv.status,
            "is_demo": True,
            "source": "demo",
            "recorded_at": now.isoformat(),
        })

    db.commit()
    return snapshots
