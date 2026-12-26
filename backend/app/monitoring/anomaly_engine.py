from datetime import datetime, timezone
from typing import Any, Dict, List
import numpy as np
from sklearn.ensemble import IsolationForest
from sqlalchemy.orm import Session

from app.models.models import Incident, InfrastructureMetric, MonitoringThreshold, Server


def analyze_infrastructure_anomalies(db: Session, environment: str = "all") -> Dict[str, Any]:
    """
    Analyze server time-series metrics using statistical thresholds, moving averages,
    standard deviation (z-score), and scikit-learn IsolationForest.
    Explicitly distinguishes:
      - observed_anomaly: statistical deviation or threshold breach observed in metrics
      - risk_estimate: estimated operational risk based on sustained trend or variance
      - confirmed_failure: confirmed active critical incident or offline state
    """
    server_query = db.query(Server)
    if environment != "all":
        server_query = server_query.filter(Server.environment == environment)
    servers = server_query.all()

    thresholds = {t.metric_name: t for t in db.query(MonitoringThreshold).all()}
    cpu_t = thresholds.get("cpu")
    mem_t = thresholds.get("memory")
    disk_t = thresholds.get("disk")

    findings: List[Dict[str, Any]] = []
    confirmed_failures = 0
    observed_anomalies = 0
    risk_estimates = 0

    for srv in servers:
        recent_metrics = (
            db.query(InfrastructureMetric)
            .filter(InfrastructureMetric.server_id == srv.id)
            .order_by(InfrastructureMetric.recorded_at.desc())
            .limit(30)
            .all()
        )
        recent_metrics = list(reversed(recent_metrics))
        active_incidents = (
            db.query(Incident)
            .filter(
                Incident.server_id == srv.id,
                Incident.status.in_(["detected", "investigating", "recovery_initiated"]),
            )
            .all()
        )

        # Confirmed failure check
        if srv.status == "offline" or any(i.severity == "critical" for i in active_incidents):
            confirmed_failures += 1
            findings.append({
                "id": f"cf-{srv.id}",
                "server_id": srv.id,
                "server_name": srv.hostname,
                "environment": srv.environment,
                "classification": "confirmed_failure",
                "category": "Confirmed Service / Host Failure",
                "severity": "critical",
                "confidence_note": "Confirmed by active critical incident or failed health check",
                "explanation": (
                    f"Server {srv.hostname} has a confirmed operational failure "
                    f"(status: {srv.status}, active critical incidents: {len(active_incidents)})."
                ),
                "metrics_summary": {
                    "cpu_usage": srv.cpu_usage,
                    "ram_usage": srv.ram_usage,
                    "disk_usage": srv.disk_usage,
                    "z_score_cpu": 0.0,
                    "moving_avg_cpu": srv.cpu_usage,
                },
                "recommendations": [
                    "Verify node network reachability and systemd service status.",
                    "Inspect recent incident logs and container exit codes.",
                    "Execute approved recovery playbook or Kubernetes rollout restart.",
                ],
                "is_demo": srv.is_demo,
                "detected_at": datetime.now(timezone.utc).isoformat(),
            })

        if len(recent_metrics) < 5:
            continue

        cpu_series = np.array([m.cpu_usage for m in recent_metrics], dtype=float)
        ram_series = np.array([m.ram_usage for m in recent_metrics], dtype=float)
        disk_series = np.array([m.disk_usage for m in recent_metrics], dtype=float)
        net_series = np.array([m.network_in_mbps + m.network_out_mbps for m in recent_metrics], dtype=float)

        cpu_ma = float(np.mean(cpu_series[-6:]))
        cpu_std = float(np.std(cpu_series)) or 1.0
        cpu_z = float((srv.cpu_usage - np.mean(cpu_series)) / cpu_std)

        ram_ma = float(np.mean(ram_series[-6:]))
        ram_std = float(np.std(ram_series)) or 1.0
        ram_z = float((srv.ram_usage - np.mean(ram_series)) / ram_std)

        net_std = float(np.std(net_series)) or 1.0
        net_z = float(((srv.network_in_mbps + srv.network_out_mbps) - np.mean(net_series)) / net_std)

        # Multivariate Isolation Forest check on recent window
        iso_anomaly = False
        if len(recent_metrics) >= 12:
            features = np.column_stack([cpu_series, ram_series, net_series])
            model = IsolationForest(contamination=0.12, random_state=42)
            preds = model.fit_predict(features)
            iso_anomaly = bool(preds[-1] == -1)

        # 1. CPU Spike / Sustained High CPU
        if (cpu_t and srv.cpu_usage >= cpu_t.warning_threshold) or cpu_z >= 2.0 or iso_anomaly:
            is_crit = bool(cpu_t and srv.cpu_usage >= cpu_t.critical_threshold)
            classification = "observed_anomaly" if (cpu_z >= 1.5 or is_crit or iso_anomaly) else "risk_estimate"
            if classification == "observed_anomaly":
                observed_anomalies += 1
            else:
                risk_estimates += 1

            findings.append({
                "id": f"cpu-{srv.id}",
                "server_id": srv.id,
                "server_name": srv.hostname,
                "environment": srv.environment,
                "classification": classification,
                "category": "CPU Spike / Sustained Saturation",
                "severity": "critical" if is_crit else "high" if cpu_z >= 2.0 else "medium",
                "confidence_note": (
                    f"Moving avg {cpu_ma:.1f}%, z-score {cpu_z:.2f}"
                    + (", IsolationForest outlier" if iso_anomaly else "")
                ),
                "explanation": (
                    f"Server {srv.hostname} is experiencing elevated CPU utilization ({srv.cpu_usage:.1f}% vs "
                    f"6-interval moving average of {cpu_ma:.1f}%). "
                    + (
                        "CPU usage has crossed the critical threshold."
                        if is_crit
                        else "Statistical deviation indicates abnormal compute load."
                    )
                ),
                "metrics_summary": {
                    "cpu_usage": round(srv.cpu_usage, 2),
                    "ram_usage": round(srv.ram_usage, 2),
                    "disk_usage": round(srv.disk_usage, 2),
                    "z_score_cpu": round(cpu_z, 2),
                    "moving_avg_cpu": round(cpu_ma, 2),
                },
                "recommendations": [
                    "Inspect high-resource processes and container CPU throttling.",
                    "Check application logs for runaway loops or retry storms.",
                    "Scale Kubernetes replicas or restart unhealthy containers if authorized.",
                ],
                "is_demo": srv.is_demo,
                "detected_at": datetime.now(timezone.utc).isoformat(),
            })

        # 2. Memory Pressure / Leak Risk
        ram_trend = float(ram_series[-1] - ram_series[0])
        if (mem_t and srv.ram_usage >= mem_t.warning_threshold) or (ram_trend > 8.0 and ram_z > 1.5):
            is_crit = bool(mem_t and srv.ram_usage >= mem_t.critical_threshold)
            classification = "observed_anomaly" if is_crit or ram_z >= 2.0 else "risk_estimate"
            if classification == "observed_anomaly":
                observed_anomalies += 1
            else:
                risk_estimates += 1

            findings.append({
                "id": f"mem-{srv.id}",
                "server_id": srv.id,
                "server_name": srv.hostname,
                "environment": srv.environment,
                "classification": classification,
                "category": "Memory Anomaly / Exhaustion Risk",
                "severity": "critical" if is_crit else "medium",
                "confidence_note": f"6-interval avg {ram_ma:.1f}%, net drift {ram_trend:+.1f}%",
                "explanation": (
                    f"Server {srv.hostname} exhibits elevated memory pressure at {srv.ram_usage:.1f}% "
                    f"(window change {ram_trend:+.1f}%). Risk of OOM termination if growth continues."
                ),
                "metrics_summary": {
                    "cpu_usage": round(srv.cpu_usage, 2),
                    "ram_usage": round(srv.ram_usage, 2),
                    "disk_usage": round(srv.disk_usage, 2),
                    "z_score_cpu": round(cpu_z, 2),
                    "moving_avg_cpu": round(cpu_ma, 2),
                },
                "recommendations": [
                    "Audit heap allocation and container memory limits.",
                    "Review recent deployments for memory leaks.",
                    "Increase memory limits or execute graceful service restart.",
                ],
                "is_demo": srv.is_demo,
                "detected_at": datetime.now(timezone.utc).isoformat(),
            })

        # 3. Disk Capacity Warning
        disk_growth = float(disk_series[-1] - disk_series[0])
        if disk_t and srv.disk_usage >= disk_t.warning_threshold:
            risk_estimates += 1
            findings.append({
                "id": f"disk-{srv.id}",
                "server_id": srv.id,
                "server_name": srv.hostname,
                "environment": srv.environment,
                "classification": "risk_estimate",
                "category": "Disk Capacity Exhaustion Risk",
                "severity": "critical" if srv.disk_usage >= disk_t.critical_threshold else "medium",
                "confidence_note": f"Disk at {srv.disk_usage:.1f}%, trend {disk_growth:+.2f}%",
                "explanation": (
                    f"Server {srv.hostname} disk utilization reached {srv.disk_usage:.1f}%, "
                    f"exceeding the configured {disk_t.warning_threshold:.0f}% warning threshold."
                ),
                "metrics_summary": {
                    "cpu_usage": round(srv.cpu_usage, 2),
                    "ram_usage": round(srv.ram_usage, 2),
                    "disk_usage": round(srv.disk_usage, 2),
                    "z_score_cpu": round(cpu_z, 2),
                    "moving_avg_cpu": round(cpu_ma, 2),
                },
                "recommendations": [
                    "Run Ansible 'Clean Temporary Files & Rotated Logs' playbook.",
                    "Check logrotate rules and orphaned container volumes.",
                ],
                "is_demo": srv.is_demo,
                "detected_at": datetime.now(timezone.utc).isoformat(),
            })

        # 4. Unusual Network Traffic
        if net_z >= 2.2:
            observed_anomalies += 1
            findings.append({
                "id": f"net-{srv.id}",
                "server_id": srv.id,
                "server_name": srv.hostname,
                "environment": srv.environment,
                "classification": "observed_anomaly",
                "category": "Unusual Network Traffic",
                "severity": "medium",
                "confidence_note": f"Network throughput z-score {net_z:.2f}",
                "explanation": (
                    f"Server {srv.hostname} recorded a network throughput spike "
                    f"({srv.network_in_mbps + srv.network_out_mbps:.1f} Mbps total, z-score {net_z:.2f})."
                ),
                "metrics_summary": {
                    "cpu_usage": round(srv.cpu_usage, 2),
                    "ram_usage": round(srv.ram_usage, 2),
                    "disk_usage": round(srv.disk_usage, 2),
                    "z_score_cpu": round(cpu_z, 2),
                    "moving_avg_cpu": round(cpu_ma, 2),
                },
                "recommendations": [
                    "Inspect ingress traffic patterns and API rate limits.",
                    "Check upstream proxy and service mesh telemetry.",
                ],
                "is_demo": srv.is_demo,
                "detected_at": datetime.now(timezone.utc).isoformat(),
            })

    return {
        "analyzed_servers": len(servers),
        "summary": {
            "observed_anomalies": observed_anomalies,
            "risk_estimates": risk_estimates,
            "confirmed_failures": confirmed_failures,
        },
        "findings": findings,
        "engine_details": {
            "methods": ["Statistical Thresholds", "6-Interval Moving Average", "Z-Score Deviation", "scikit-learn IsolationForest"],
            "note": "Findings distinguish observed metric anomalies and risk estimates from confirmed failures.",
        },
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
