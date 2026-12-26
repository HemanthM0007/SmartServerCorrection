from typing import Any, Dict, List
from kubernetes import client as k8s_client, config as k8s_config

from app.core.config import get_settings

settings = get_settings()

DEMO_K8S_STATE = {
    "cluster_name": "autoheal-prod-eks (Demo)",
    "cluster_status": "Healthy",
    "nodes": [
        {"name": "k8s-node-01", "status": "Ready", "role": "worker", "cpu_allocatable": "32", "memory_allocatable": "128Gi", "pods": 18},
        {"name": "k8s-node-02", "status": "Ready", "role": "worker", "cpu_allocatable": "32", "memory_allocatable": "128Gi", "pods": 16},
        {"name": "k8s-cp-01", "status": "Ready", "role": "control-plane", "cpu_allocatable": "8", "memory_allocatable": "32Gi", "pods": 7},
    ],
    "deployments": [
        {"name": "autoheal-api", "namespace": "autoheal-prod", "desired": 3, "ready": 3, "available": 3, "status": "Healthy"},
        {"name": "billing-worker", "namespace": "autoheal-prod", "desired": 2, "ready": 2, "available": 2, "status": "Healthy"},
        {"name": "telemetry-ingestor", "namespace": "autoheal-prod", "desired": 2, "ready": 2, "available": 2, "status": "Healthy"},
        {"name": "reporting-cron", "namespace": "autoheal-staging", "desired": 1, "ready": 0, "available": 0, "status": "Degraded"},
    ],
    "pods": [
        {"name": "autoheal-api-6f9c8b4d7-k9x2p", "namespace": "autoheal-prod", "phase": "Running", "ready": True, "restarts": 0, "node": "k8s-node-01"},
        {"name": "autoheal-api-6f9c8b4d7-m4n8v", "namespace": "autoheal-prod", "phase": "Running", "ready": True, "restarts": 0, "node": "k8s-node-02"},
        {"name": "billing-worker-7c9f4d8b6-p2q9w", "namespace": "autoheal-prod", "phase": "Running", "ready": True, "restarts": 1, "node": "k8s-node-01"},
        {"name": "telemetry-ingestor-5b8d7f-r7t3z", "namespace": "autoheal-prod", "phase": "Running", "ready": True, "restarts": 0, "node": "k8s-node-02"},
        {"name": "reporting-cron-9d4c2b-x8v1q", "namespace": "autoheal-staging", "phase": "CrashLoopBackOff", "ready": False, "restarts": 4, "node": "k8s-node-02"},
    ],
    "services": [
        {"name": "autoheal-api-svc", "namespace": "autoheal-prod", "type": "ClusterIP", "cluster_ip": "10.96.14.22", "ports": "8000/TCP"},
        {"name": "prometheus-svc", "namespace": "monitoring", "type": "ClusterIP", "cluster_ip": "10.96.44.10", "ports": "9090/TCP"},
        {"name": "grafana-svc", "namespace": "monitoring", "type": "LoadBalancer", "cluster_ip": "10.96.44.80", "ports": "3000/TCP"},
    ],
}


class KubernetesIntegrationClient:
    def _load_api(self):
        try:
            k8s_config.load_incluster_config()
        except Exception:
            if settings.KUBECONFIG:
                k8s_config.load_kube_config(config_file=settings.KUBECONFIG)
            else:
                k8s_config.load_kube_config()
        return k8s_client.CoreV1Api(), k8s_client.AppsV1Api()

    def get_status(self) -> Dict[str, Any]:
        try:
            core_v1, _ = self._load_api()
            nodes = core_v1.list_node(_request_timeout=2)
            return {
                "connected": True,
                "mode": "live",
                "node_count": len(nodes.items),
            }
        except Exception as exc:
            return {
                "connected": False,
                "mode": "demo",
                "error": str(exc),
                "node_count": len(DEMO_K8S_STATE["nodes"]),
            }

    def get_overview(self, force_demo: bool = False) -> Dict[str, Any]:
        if not force_demo:
            try:
                core_v1, apps_v1 = self._load_api()
                nodes_raw = core_v1.list_node(_request_timeout=3).items
                pods_raw = core_v1.list_pod_for_all_namespaces(_request_timeout=3).items
                deps_raw = apps_v1.list_deployment_for_all_namespaces(_request_timeout=3).items
                svcs_raw = core_v1.list_service_for_all_namespaces(_request_timeout=3).items

                nodes = [
                    {
                        "name": n.metadata.name,
                        "status": next((c.type for c in (n.status.conditions or []) if c.type == "Ready" and c.status == "True"), "NotReady"),
                        "role": "control-plane" if any("control-plane" in k for k in (n.metadata.labels or {})) else "worker",
                        "cpu_allocatable": (n.status.allocatable or {}).get("cpu", "0"),
                        "memory_allocatable": (n.status.allocatable or {}).get("memory", "0"),
                        "pods": sum(1 for p in pods_raw if p.spec.node_name == n.metadata.name),
                    }
                    for n in nodes_raw
                ]
                deployments = [
                    {
                        "name": d.metadata.name,
                        "namespace": d.metadata.namespace,
                        "desired": d.spec.replicas or 0,
                        "ready": d.status.ready_replicas or 0,
                        "available": d.status.available_replicas or 0,
                        "status": "Healthy" if (d.status.ready_replicas or 0) >= (d.spec.replicas or 0) else "Degraded",
                    }
                    for d in deps_raw
                ]
                pods = [
                    {
                        "name": p.metadata.name,
                        "namespace": p.metadata.namespace,
                        "phase": p.status.phase,
                        "ready": all(cs.ready for cs in (p.status.container_statuses or [])) if p.status.container_statuses else False,
                        "restarts": sum(cs.restart_count for cs in (p.status.container_statuses or [])),
                        "node": p.spec.node_name or "-",
                    }
                    for p in pods_raw[:50]
                ]
                services = [
                    {
                        "name": s.metadata.name,
                        "namespace": s.metadata.namespace,
                        "type": s.spec.type,
                        "cluster_ip": s.spec.cluster_ip,
                        "ports": ", ".join(f"{p.port}/{p.protocol}" for p in (s.spec.ports or [])),
                    }
                    for s in svcs_raw[:40]
                ]
                return {
                    "mode": "live",
                    "connected": True,
                    "cluster_name": "Connected Kubernetes Cluster",
                    "cluster_status": "Healthy",
                    "nodes": nodes,
                    "deployments": deployments,
                    "pods": pods,
                    "services": services,
                }
            except Exception:
                pass

        return {
            "mode": "demo",
            "connected": False,
            **DEMO_K8S_STATE,
        }

    def restart_deployment(self, name: str, namespace: str = "autoheal-prod", force_demo: bool = False) -> Dict[str, Any]:
        if not force_demo:
            try:
                from datetime import datetime, timezone
                _, apps_v1 = self._load_api()
                patch = {
                    "spec": {
                        "template": {
                            "metadata": {
                                "annotations": {
                                    "autoheal.io/restartedAt": datetime.now(timezone.utc).isoformat()
                                }
                            }
                        }
                    }
                }
                apps_v1.patch_namespaced_deployment(name=name, namespace=namespace, body=patch)
                return {
                    "success": True,
                    "mode": "live",
                    "message": f"Triggered Kubernetes rollout restart for {namespace}/{name}.",
                }
            except Exception:
                pass

        for dep in DEMO_K8S_STATE["deployments"]:
            if dep["name"] == name:
                dep["ready"] = dep["desired"]
                dep["available"] = dep["desired"]
                dep["status"] = "Healthy"
                for pod in DEMO_K8S_STATE["pods"]:
                    if pod["name"].startswith(name):
                        pod["phase"] = "Running"
                        pod["ready"] = True
                return {
                    "success": True,
                    "mode": "demo",
                    "message": f"[DEMO] Simulated rollout restart of deployment '{name}' in '{namespace}'.",
                }
        return {"success": False, "mode": "demo", "message": f"Deployment '{name}' not found."}

    def scale_deployment(self, name: str, replicas: int, namespace: str = "autoheal-prod", force_demo: bool = False) -> Dict[str, Any]:
        if not force_demo:
            try:
                _, apps_v1 = self._load_api()
                apps_v1.patch_namespaced_deployment_scale(
                    name=name,
                    namespace=namespace,
                    body={"spec": {"replicas": replicas}},
                )
                return {
                    "success": True,
                    "mode": "live",
                    "message": f"Scaled deployment {namespace}/{name} to {replicas} replicas.",
                }
            except Exception:
                pass

        for dep in DEMO_K8S_STATE["deployments"]:
            if dep["name"] == name:
                dep["desired"] = replicas
                dep["ready"] = replicas
                dep["available"] = replicas
                dep["status"] = "Healthy" if replicas > 0 else "Scaled to Zero"
                return {
                    "success": True,
                    "mode": "demo",
                    "message": f"[DEMO] Simulated scaling of deployment '{name}' to {replicas} replicas.",
                }
        return {"success": False, "mode": "demo", "message": f"Deployment '{name}' not found."}

    def get_pod_logs(self, pod_name: str, namespace: str = "autoheal-prod") -> Dict[str, Any]:
        try:
            core_v1, _ = self._load_api()
            logs = core_v1.read_namespaced_pod_log(name=pod_name, namespace=namespace, tail_lines=100)
            return {"mode": "live", "pod": pod_name, "logs": logs}
        except Exception:
            return {
                "mode": "demo",
                "pod": pod_name,
                "logs": (
                    f"[DEMO POD LOGS: {namespace}/{pod_name}]\n"
                    "2026-12-10T16:10:02Z INFO  uvicorn.access - Started server process [1]\n"
                    "2026-12-10T16:10:04Z INFO  healthcheck - Readiness probe succeeded (200 OK)\n"
                    "2026-12-10T16:12:19Z INFO  metrics - Prometheus /metrics scrape latency 4.2ms\n"
                ),
            }
