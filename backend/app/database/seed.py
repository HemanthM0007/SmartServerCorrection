import math
import os
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.models import (
    AutomationExecution,
    AutomationPlaybook,
    DeploymentHistory,
    Incident,
    InfrastructureMetric,
    IntegrationConfig,
    MonitoringThreshold,
    Notification,
    NotificationPreference,
    RecoveryHistory,
    RecoveryPolicy,
    Server,
    SystemLog,
    User,
)

settings = get_settings()


def seed_database(db: Session) -> None:
    """Seed initial thresholds, playbooks, recovery policies, integrations, and demo dataset."""
    now = datetime.now(timezone.utc)

    # Optional bootstrap user from environment only (never hardcoded)
    bootstrap_email = os.getenv("AUTOHEAL_BOOTSTRAP_EMAIL")
    bootstrap_password = os.getenv("AUTOHEAL_BOOTSTRAP_PASSWORD")
    if bootstrap_email and bootstrap_password:
        existing_user = db.query(User).filter(User.email == bootstrap_email).first()
        if not existing_user:
            user = User(
                full_name=os.getenv("AUTOHEAL_BOOTSTRAP_NAME", "Platform Administrator"),
                email=bootstrap_email,
                hashed_password=hash_password(bootstrap_password),
                role="admin",
                job_title="Principal SRE",
            )
            db.add(user)
            db.flush()
            db.add(NotificationPreference(user_id=user.id))

    # 1. Monitoring Thresholds
    default_thresholds = [
        ("cpu", 75.0, 90.0, "%"),
        ("memory", 80.0, 95.0, "%"),
        ("disk", 80.0, 95.0, "%"),
        ("network", 750.0, 950.0, "Mbps"),
    ]
    for metric_name, warn, crit, unit in default_thresholds:
        if not db.query(MonitoringThreshold).filter(MonitoringThreshold.metric_name == metric_name).first():
            db.add(
                MonitoringThreshold(
                    metric_name=metric_name,
                    warning_threshold=warn,
                    critical_threshold=crit,
                    unit=unit,
                    updated_by="system",
                )
            )

    # 2. Integration Configurations (no secrets stored here)
    default_integrations = [
        (
            "prometheus",
            "Prometheus Metrics Engine",
            settings.PROMETHEUS_URL,
            True,
            {"scrape_interval": "15s", "mode": settings.MONITORING_MODE, "node_exporter": True, "cadvisor": True},
        ),
        (
            "grafana",
            "Grafana Observability",
            settings.GRAFANA_URL,
            True,
            {"org_id": 1, "datasource": "Prometheus", "embed_enabled": True},
        ),
        (
            "ansible",
            "Ansible Automation Engine",
            None,
            True,
            {"allow_live_execution": settings.ANSIBLE_ALLOW_LIVE_EXECUTION, "inventory": "hosts.ini"},
        ),
        (
            "docker",
            "Docker Engine",
            settings.DOCKER_HOST or "unix:///var/run/docker.sock",
            True,
            {"collect_cadvisor": True},
        ),
        (
            "kubernetes",
            "Kubernetes Control Plane",
            None,
            True,
            {"default_namespace": "autoheal-prod", "in_cluster": False},
        ),
        (
            "jenkins",
            "Jenkins CI/CD",
            settings.JENKINS_URL,
            True,
            {"credentials_configured": bool(settings.JENKINS_USER and settings.JENKINS_API_TOKEN)},
        ),
        (
            "self_healing",
            "AutoHeal Recovery Engine",
            None,
            settings.SELF_HEALING_ENABLED,
            {
                "auto_mode": settings.SELF_HEALING_AUTO_MODE,
                "cooldown_seconds": settings.SELF_HEALING_COOLDOWN_SECONDS,
                "max_retries": settings.SELF_HEALING_MAX_RETRIES,
            },
        ),
    ]
    for key, display_name, endpoint_url, is_enabled, cfg in default_integrations:
        if not db.query(IntegrationConfig).filter(IntegrationConfig.key == key).first():
            db.add(
                IntegrationConfig(
                    key=key,
                    display_name=display_name,
                    endpoint_url=endpoint_url,
                    is_enabled=is_enabled,
                    config_json=cfg,
                )
            )

    # 3. Predefined Validated Ansible Playbooks
    playbooks_data = [
        (
            "restart-app-service",
            "Restart Application Service",
            "Gracefully restarts the systemd application service and verifies health endpoint.",
            "restart_service.yml",
            "service_recovery",
            "medium",
            True,
        ),
        (
            "restart-docker-container",
            "Restart Docker Container",
            "Performs controlled container restart via Ansible Docker module and checks health.",
            "restart_container.yml",
            "container_recovery",
            "medium",
            True,
        ),
        (
            "clean-temp-files",
            "Clean Temporary Files & Rotated Logs",
            "Safely removes expired /tmp artifacts and compressed logs older than 7 days.",
            "clean_temp_files.yml",
            "disk_remediation",
            "low",
            False,
        ),
        (
            "check-disk-usage",
            "Check Disk Usage & Inodes",
            "Audits filesystem partitions, inode utilization, and top space consumers.",
            "check_disk_usage.yml",
            "diagnostics",
            "low",
            False,
        ),
        (
            "restart-failed-service",
            "Restart Failed Systemd Units",
            "Detects failed systemd units and executes safe restart with post-check.",
            "restart_failed_service.yml",
            "service_recovery",
            "medium",
            True,
        ),
        (
            "deploy-application",
            "Deploy Application Release",
            "Pulls verified release artifact, updates configuration, and runs rolling restart.",
            "deploy_application.yml",
            "deployment",
            "high",
            True,
        ),
        (
            "configure-server",
            "Configure Server Baseline",
            "Applies hardened sysctl parameters, NTP sync, and Node Exporter configuration.",
            "configure_server.yml",
            "configuration",
            "medium",
            True,
        ),
        (
            "server-health-check",
            "Perform Comprehensive Health Check",
            "Collects CPU load, memory pressure, disk headroom, and open socket diagnostics.",
            "health_check.yml",
            "diagnostics",
            "low",
            False,
        ),
    ]
    playbook_objs = {}
    for slug, name, desc, pb_file, cat, risk, confirm in playbooks_data:
        pb = db.query(AutomationPlaybook).filter(AutomationPlaybook.slug == slug).first()
        if not pb:
            pb = AutomationPlaybook(
                slug=slug,
                name=name,
                description=desc,
                playbook_file=pb_file,
                category=cat,
                risk_level=risk,
                requires_confirmation=confirm,
                allowed_environments=["development", "staging", "production"],
                last_executed_at=now - timedelta(hours=3),
                last_status="success",
                last_duration_seconds=4.2,
            )
            db.add(pb)
            db.flush()
        playbook_objs[slug] = pb

    # 4. Self-Healing Recovery Policies
    policies_data = [
        (
            "high_cpu_mitigation",
            "High CPU Threshold Recovery",
            "High CPU usage",
            "critical",
            "kubernetes",
            "scale_up_or_diagnose",
            True,
            3,
            300,
        ),
        (
            "failed_container_restart",
            "Unhealthy Container Auto-Restart",
            "Container failure",
            "high",
            "docker",
            "restart_unhealthy_container",
            True,
            3,
            180,
        ),
        (
            "high_memory_remediation",
            "High Memory Pressure Mitigation",
            "High memory usage",
            "critical",
            "ansible",
            "restart-app-service",
            True,
            2,
            300,
        ),
        (
            "disk_exhaustion_cleanup",
            "Disk Space Exhaustion Cleanup",
            "Disk exhaustion",
            "high",
            "ansible",
            "clean-temp-files",
            True,
            2,
            600,
        ),
        (
            "k8s_pod_recovery",
            "Kubernetes Pod CrashLoop Recovery",
            "Kubernetes pod failure",
            "high",
            "kubernetes",
            "rollout_restart_deployment",
            True,
            3,
            240,
        ),
        (
            "server_unavailable_check",
            "Server Unreachable Recovery Check",
            "Server unavailable",
            "critical",
            "ansible",
            "server-health-check",
            True,
            2,
            300,
        ),
    ]
    for pkey, pname, cat, sev, act_type, act_target, auto_exec, retries, cooldown in policies_data:
        if not db.query(RecoveryPolicy).filter(RecoveryPolicy.policy_key == pkey).first():
            db.add(
                RecoveryPolicy(
                    policy_key=pkey,
                    name=pname,
                    trigger_category=cat,
                    severity_threshold=sev,
                    action_type=act_type,
                    action_target=act_target,
                    auto_execute=auto_exec,
                    max_retries=retries,
                    cooldown_seconds=cooldown,
                    is_enabled=True,
                )
            )

    # 5. Demo Infrastructure Dataset (clearly tagged is_demo=True)
    if db.query(Server).count() == 0:
        demo_servers = [
            ("SRV-001", "prod-api-01", "10.24.10.11", "Ubuntu 24.04 LTS", "production", "us-east-1", "api-gateway", 16, 64.0, 500.0, 42.4, 58.1, 44.0, 214.5, 189.2, 2419200, "healthy"),
            ("SRV-002", "prod-app-02", "10.24.10.12", "Ubuntu 24.04 LTS", "production", "us-east-1", "app-worker", 16, 64.0, 500.0, 81.2, 74.6, 51.3, 310.4, 298.1, 1814400, "warning"),
            ("SRV-003", "prod-db-01", "10.24.11.20", "Debian 12 Bookworm", "production", "us-east-1", "postgresql-primary", 32, 128.0, 2000.0, 53.8, 69.2, 62.5, 428.0, 390.5, 5184000, "healthy"),
            ("SRV-004", "prod-k8s-node-01", "10.24.12.31", "Ubuntu 24.04 LTS", "production", "us-west-2", "k8s-worker", 32, 128.0, 1000.0, 47.1, 61.8, 39.4, 512.7, 478.9, 3456000, "healthy"),
            ("SRV-005", "stg-api-01", "10.24.20.11", "Ubuntu 24.04 LTS", "staging", "us-east-1", "api-gateway", 8, 32.0, 250.0, 31.6, 48.2, 34.0, 95.3, 84.1, 950400, "healthy"),
            ("SRV-006", "stg-worker-01", "10.24.20.14", "Rocky Linux 9.4", "staging", "us-east-1", "celery-worker", 8, 32.0, 250.0, 64.5, 79.4, 83.2, 142.0, 118.4, 604800, "warning"),
            ("SRV-007", "dev-sandbox-01", "10.24.30.10", "Ubuntu 24.04 LTS", "development", "eu-west-1", "dev-cluster", 8, 16.0, 200.0, 22.3, 39.1, 28.5, 41.8, 36.2, 432000, "healthy"),
            ("SRV-008", "prod-cache-01", "10.24.11.45", "Alpine Linux 3.20", "production", "us-east-1", "redis-cluster", 8, 32.0, 120.0, 38.9, 54.0, 21.8, 384.2, 372.0, 4320000, "healthy"),
        ]
        server_objs = []
        for idx, row in enumerate(demo_servers):
            srv = Server(
                server_code=row[0],
                hostname=row[1],
                ip_address=row[2],
                os_name=row[3],
                environment=row[4],
                region=row[5],
                role=row[6],
                cpu_cores=row[7],
                memory_gb=row[8],
                disk_gb=row[9],
                cpu_usage=row[10],
                ram_usage=row[11],
                disk_usage=row[12],
                network_in_mbps=row[13],
                network_out_mbps=row[14],
                uptime_seconds=row[15],
                status=row[16],
                prometheus_instance=f"{row[2]}:9100",
                is_demo=True,
                last_health_check=now - timedelta(seconds=10 + idx * 3),
            )
            db.add(srv)
            db.flush()
            server_objs.append(srv)

        # Seed 24 time-series points over last 2 hours for each server
        for srv in server_objs:
            for step in range(24):
                ts = now - timedelta(minutes=(23 - step) * 5)
                wave = math.sin((step + srv.id) * 0.45) * 6.5
                cpu_val = max(5.0, min(98.0, srv.cpu_usage + wave))
                ram_val = max(10.0, min(97.0, srv.ram_usage + wave * 0.5))
                disk_val = max(5.0, min(96.0, srv.disk_usage + (step * 0.04)))
                db.add(
                    InfrastructureMetric(
                        server_id=srv.id,
                        cpu_usage=round(cpu_val, 2),
                        ram_usage=round(ram_val, 2),
                        disk_usage=round(disk_val, 2),
                        network_in_mbps=round(max(5.0, srv.network_in_mbps + wave * 4.0), 2),
                        network_out_mbps=round(max(5.0, srv.network_out_mbps + wave * 3.2), 2),
                        disk_io_mbps=round(max(2.0, 24.0 + abs(wave) * 3.1), 2),
                        active_containers=6 + (srv.id % 5),
                        source="demo",
                        is_demo=True,
                        recorded_at=ts,
                    )
                )

        # Seed initial demo incidents
        inc1 = Incident(
            incident_code="INC-1041",
            server_id=server_objs[1].id,
            server_name=server_objs[1].hostname,
            target_resource="worker-billing-7c9f",
            category="High CPU usage",
            severity="high",
            status="investigating",
            description="[DEMO] Sustained CPU utilization above 80% warning threshold on prod-app-02.",
            root_cause="Elevated batch queue concurrency during billing reconciliation job.",
            recovery_action="Monitoring threshold & prepared Kubernetes replica scale-up",
            recovery_status="pending",
            environment="production",
            is_demo=True,
            detected_at=now - timedelta(minutes=28),
        )
        inc2 = Incident(
            incident_code="INC-1040",
            server_id=server_objs[0].id,
            server_name=server_objs[0].hostname,
            target_resource="autoheal-api-gateway",
            category="Container failure",
            severity="critical",
            status="resolved",
            description="[DEMO] Container health check failed on autoheal-api-gateway (HTTP 503).",
            root_cause="Transient upstream connection pool exhaustion.",
            recovery_action="Restarted container via Docker recovery policy and verified /health",
            recovery_status="succeeded",
            environment="production",
            is_demo=True,
            detected_at=now - timedelta(hours=2, minutes=15),
            acknowledged_at=now - timedelta(hours=2, minutes=14),
            acknowledged_by="autoheal-engine",
            resolved_at=now - timedelta(hours=2, minutes=13),
            resolution_seconds=92,
        )
        inc3 = Incident(
            incident_code="INC-1039",
            server_id=server_objs[5].id,
            server_name=server_objs[5].hostname,
            target_resource="/var/log",
            category="Disk exhaustion",
            severity="medium",
            status="resolved",
            description="[DEMO] Disk utilization crossed 85% threshold on stg-worker-01.",
            root_cause="Unrotated worker debug archives accumulated in /var/tmp.",
            recovery_action="Executed Ansible clean-temp-files playbook",
            recovery_status="succeeded",
            environment="staging",
            is_demo=True,
            detected_at=now - timedelta(hours=6),
            acknowledged_at=now - timedelta(hours=5, minutes=59),
            acknowledged_by="autoheal-engine",
            resolved_at=now - timedelta(hours=5, minutes=58),
            resolution_seconds=64,
        )
        db.add_all([inc1, inc2, inc3])
        db.flush()

        # Seed demo recovery history
        db.add_all([
            RecoveryHistory(
                recovery_code="REC-2081",
                incident_id=inc2.id,
                server_name=server_objs[0].hostname,
                trigger_source="demo_simulation",
                policy_name="Unhealthy Container Auto-Restart",
                mechanism="docker",
                action_taken="[DEMO] Restarted container autoheal-api-gateway",
                retry_attempt=1,
                status="succeeded",
                verification_result="HTTP 200 OK verified on container health endpoint after 12s.",
                logs="[DEMO] Alert validated -> Policy matched -> Container restarted -> Health check passed.",
                is_demo=True,
                started_at=now - timedelta(hours=2, minutes=14),
                completed_at=now - timedelta(hours=2, minutes=13),
                duration_seconds=18.4,
            ),
            RecoveryHistory(
                recovery_code="REC-2080",
                incident_id=inc3.id,
                server_name=server_objs[5].hostname,
                trigger_source="demo_simulation",
                policy_name="Disk Space Exhaustion Cleanup",
                mechanism="ansible",
                action_taken="[DEMO] Executed clean_temp_files.yml on stg-worker-01",
                retry_attempt=1,
                status="succeeded",
                verification_result="Disk utilization dropped from 86.1% to 68.4%.",
                logs="[DEMO] PLAY [Clean temporary files] -> TASK [Remove expired logs] changed=1 -> RECAP ok=3 failed=0.",
                is_demo=True,
                started_at=now - timedelta(hours=5, minutes=59),
                completed_at=now - timedelta(hours=5, minutes=58),
                duration_seconds=11.2,
            ),
        ])

        # Seed demo automation execution history
        pb_clean = playbook_objs["clean-temp-files"]
        pb_health = playbook_objs["server-health-check"]
        db.add_all([
            AutomationExecution(
                execution_code="EXE-5012",
                playbook_id=pb_clean.id,
                playbook_name=pb_clean.name,
                target_server="stg-worker-01",
                triggered_by="autoheal-engine",
                trigger_source="self_healing",
                execution_mode="simulated",
                status="success",
                duration_seconds=11.2,
                logs="[SIMULATED] PLAY [Clean temporary files] ***\nTASK [Gathering Facts] ok: [stg-worker-01]\nTASK [Prune temp files > 7d] changed: [stg-worker-01]\nPLAY RECAP: ok=3 changed=1 unreachable=0 failed=0",
                started_at=now - timedelta(hours=5, minutes=59),
                completed_at=now - timedelta(hours=5, minutes=58),
            ),
            AutomationExecution(
                execution_code="EXE-5011",
                playbook_id=pb_health.id,
                playbook_name=pb_health.name,
                target_server="prod-api-01",
                triggered_by="system-scheduler",
                trigger_source="manual",
                execution_mode="simulated",
                status="success",
                duration_seconds=4.8,
                logs="[SIMULATED] PLAY [Server Health Check] ***\nTASK [Verify systemd services] ok: [prod-api-01]\nTASK [Check memory & load average] ok: [prod-api-01]\nPLAY RECAP: ok=4 changed=0 unreachable=0 failed=0",
                started_at=now - timedelta(hours=3),
                completed_at=now - timedelta(hours=2, minutes=59),
            ),
        ])

        # Seed demo Jenkins deployment history
        db.add_all([
            DeploymentHistory(
                pipeline_name="autoheal-core-api",
                build_number=142,
                branch="main",
                commit_sha="8f3a91c",
                triggered_by="ci-webhook",
                build_status="success",
                deployment_status="deployed",
                environment="production",
                duration_seconds=134.5,
                logs="[DEMO] Stage: Lint & Test (passed) -> Build Docker Image -> Push Registry -> Rollout Kubernetes Deployment (ready 3/3)",
                is_demo=True,
                executed_at=now - timedelta(hours=4),
            ),
            DeploymentHistory(
                pipeline_name="autoheal-web-dashboard",
                build_number=98,
                branch="main",
                commit_sha="4d12e0b",
                triggered_by="ci-webhook",
                build_status="success",
                deployment_status="deployed",
                environment="staging",
                duration_seconds=89.2,
                logs="[DEMO] Stage: TypeScript Check -> Vite Production Bundle -> Nginx Container Update -> Smoke Test OK",
                is_demo=True,
                executed_at=now - timedelta(hours=7),
            ),
        ])

        # Seed initial notifications & logs
        db.add_all([
            Notification(
                title="Warning Threshold Crossed (Demo)",
                message="[DEMO] prod-app-02 CPU utilization reached 81.2% (warning threshold: 75%).",
                severity="warning",
                category="monitoring",
                is_demo=True,
                created_at=now - timedelta(minutes=28),
            ),
            Notification(
                title="Self-Healing Recovery Succeeded (Demo)",
                message="[DEMO] Container autoheal-api-gateway on prod-api-01 recovered in 18.4s.",
                severity="success",
                category="recovery",
                is_demo=True,
                created_at=now - timedelta(hours=2, minutes=13),
            ),
        ])

        db.add_all([
            SystemLog(
                source="prometheus",
                server_name="prod-app-02",
                component="node_exporter",
                severity="warning",
                message="[DEMO] CPU utilization 81.2% exceeded warning threshold (75%).",
                metadata_json={"metric": "cpu_usage", "value": 81.2},
                is_demo=True,
                timestamp=now - timedelta(minutes=28),
            ),
            SystemLog(
                source="self-healing",
                server_name="prod-api-01",
                component="recovery_engine",
                severity="info",
                message="[DEMO] Verified container autoheal-api-gateway health check OK after restart.",
                metadata_json={"recovery_code": "REC-2081"},
                is_demo=True,
                timestamp=now - timedelta(hours=2, minutes=13),
            ),
            SystemLog(
                source="ansible",
                server_name="stg-worker-01",
                component="clean_temp_files.yml",
                severity="info",
                message="[DEMO] Temporary files pruned; disk headroom restored to 31.6% free.",
                metadata_json={"execution_code": "EXE-5012"},
                is_demo=True,
                timestamp=now - timedelta(hours=5, minutes=58),
            ),
        ])

    db.commit()
