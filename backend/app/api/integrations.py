from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.integrations.docker_client import DockerIntegrationClient
from app.integrations.grafana_client import GrafanaIntegrationClient
from app.integrations.jenkins_client import JenkinsIntegrationClient
from app.integrations.kubernetes_client import KubernetesIntegrationClient
from app.models.models import IntegrationConfig, User
from app.monitoring.prometheus_client import PrometheusClient
from app.schemas.schemas import IntegrationConfigUpdateRequest, K8sScaleRequest
from app.services.audit_service import append_system_log, record_audit

router = APIRouter(prefix="/api/integrations", tags=["DevOps Integrations"])


@router.get("/status")
def get_integrations_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    configs = db.query(IntegrationConfig).order_by(IntegrationConfig.id.asc()).all()
    prom = PrometheusClient().check_health()
    grafana = GrafanaIntegrationClient().get_status()
    docker = DockerIntegrationClient().get_status()
    k8s = KubernetesIntegrationClient().get_status()
    jenkins = JenkinsIntegrationClient().get_status()

    live_map = {
        "prometheus": prom,
        "grafana": grafana,
        "docker": docker,
        "kubernetes": k8s,
        "jenkins": jenkins,
    }

    items = []
    for c in configs:
        live = live_map.get(c.key, {})
        items.append({
            "key": c.key,
            "display_name": c.display_name,
            "endpoint_url": c.endpoint_url,
            "is_enabled": c.is_enabled,
            "config_json": c.config_json,
            "connected": live.get("connected", c.is_enabled),
            "details": live,
        })
    return {"integrations": items}


@router.put("/{key}")
def update_integration_config(
    key: str,
    payload: IntegrationConfigUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
):
    cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == key).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Integration configuration not found.")

    if payload.endpoint_url is not None:
        cfg.endpoint_url = payload.endpoint_url
    if payload.is_enabled is not None:
        cfg.is_enabled = payload.is_enabled
    if payload.config_json is not None:
        # Strip any accidental sensitive keys before persisting
        forbidden = {"password", "token", "secret", "private_key", "api_key"}
        clean = {k: v for k, v in payload.config_json.items() if k.lower() not in forbidden}
        merged = dict(cfg.config_json or {})
        merged.update(clean)
        cfg.config_json = merged

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="integration.update",
        resource_type="integration",
        resource_id=key,
        details=f"Updated integration configuration for {key}",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(cfg)
    return cfg


@router.get("/docker/containers")
def list_docker_containers(
    current_user: User = Depends(get_current_user),
):
    return DockerIntegrationClient().list_containers()


@router.post("/docker/containers/{container_id}/restart")
def restart_docker_container(
    container_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    res = DockerIntegrationClient().restart_container(container_id)
    append_system_log(
        db,
        source="docker",
        server_name="docker-host",
        component=container_id,
        severity="info" if res.get("success") else "error",
        message=res.get("message", "Container restart requested"),
        is_demo=res.get("mode") == "demo",
    )
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="docker.container.restart",
        resource_type="docker_container",
        resource_id=container_id,
        details=res.get("message", ""),
        user_id=current_user.id,
        status="success" if res.get("success") else "failed",
    )
    db.commit()
    return res


@router.get("/kubernetes/overview")
def get_kubernetes_overview(
    current_user: User = Depends(get_current_user),
):
    return KubernetesIntegrationClient().get_overview()


@router.post("/kubernetes/deployments/{name}/restart")
def restart_k8s_deployment(
    name: str,
    namespace: str = Query(default="autoheal-prod"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    res = KubernetesIntegrationClient().restart_deployment(name=name, namespace=namespace)
    append_system_log(
        db,
        source="kubernetes",
        server_name=namespace,
        component=name,
        severity="info" if res.get("success") else "error",
        message=res.get("message", "Kubernetes deployment restart"),
        is_demo=res.get("mode") == "demo",
    )
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="kubernetes.deployment.restart",
        resource_type="k8s_deployment",
        resource_id=f"{namespace}/{name}",
        details=res.get("message", ""),
        user_id=current_user.id,
    )
    db.commit()
    return res


@router.post("/kubernetes/deployments/{name}/scale")
def scale_k8s_deployment(
    name: str,
    payload: K8sScaleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    res = KubernetesIntegrationClient().scale_deployment(
        name=name, replicas=payload.replicas, namespace=payload.namespace
    )
    append_system_log(
        db,
        source="kubernetes",
        server_name=payload.namespace,
        component=name,
        severity="info" if res.get("success") else "error",
        message=res.get("message", "Kubernetes deployment scale"),
        is_demo=res.get("mode") == "demo",
    )
    record_audit(
        db=db,
        actor_email=current_user.email,
        action="kubernetes.deployment.scale",
        resource_type="k8s_deployment",
        resource_id=f"{payload.namespace}/{name}",
        details=res.get("message", ""),
        user_id=current_user.id,
    )
    db.commit()
    return res


@router.get("/kubernetes/pods/{name}/logs")
def get_k8s_pod_logs(
    name: str,
    namespace: str = Query(default="autoheal-prod"),
    current_user: User = Depends(get_current_user),
):
    return KubernetesIntegrationClient().get_pod_logs(pod_name=name, namespace=namespace)


@router.get("/grafana/dashboards")
def get_grafana_dashboards(
    current_user: User = Depends(get_current_user),
):
    cli = GrafanaIntegrationClient()
    return {
        "status": cli.get_status(),
        "dashboards": cli.list_dashboards(),
    }
