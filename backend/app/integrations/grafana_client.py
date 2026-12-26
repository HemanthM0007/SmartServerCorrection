from typing import Any, Dict, List, Optional
import httpx

from app.core.config import get_settings

settings = get_settings()


class GrafanaIntegrationClient:
    def __init__(self, base_url: Optional[str] = None, internal_url: Optional[str] = None):
        self.public_url = (base_url or settings.GRAFANA_URL).rstrip("/")
        self.internal_url = (internal_url or settings.GRAFANA_INTERNAL_URL).rstrip("/")

    def get_status(self) -> Dict[str, Any]:
        for target in [self.internal_url, self.public_url]:
            try:
                with httpx.Client(timeout=2.0, trust_env=False) as client:
                    resp = client.get(f"{target}/api/health")
                    if resp.status_code == 200:
                        return {
                            "connected": True,
                            "url": self.public_url,
                            "details": resp.json(),
                        }
            except Exception:
                continue
        return {
            "connected": False,
            "url": self.public_url,
            "details": {"database": "unreachable"},
        }

    def list_dashboards(self) -> List[Dict[str, str]]:
        return [
            {
                "uid": "autoheal-server-health",
                "title": "Server Health & Host Telemetry",
                "category": "Node Exporter",
                "description": "Host CPU load, memory pressure, disk saturation, and system uptime across nodes.",
                "url": f"{self.public_url}/d/autoheal-server-health/autoheal-server-health?orgId=1&refresh=5s",
                "embed_url": f"{self.public_url}/d-solo/autoheal-server-health/autoheal-server-health?orgId=1&panelId=1&theme=dark",
            },
            {
                "uid": "autoheal-containers",
                "title": "Docker & cAdvisor Container Metrics",
                "category": "cAdvisor",
                "description": "Per-container CPU throttling, working set memory, and network I/O.",
                "url": f"{self.public_url}/d/autoheal-containers/autoheal-containers?orgId=1&refresh=5s",
                "embed_url": f"{self.public_url}/d-solo/autoheal-containers/autoheal-containers?orgId=1&panelId=1&theme=dark",
            },
            {
                "uid": "autoheal-k8s-cluster",
                "title": "Kubernetes Cluster & Pod Health",
                "category": "Kubernetes",
                "description": "Node readiness, deployment replica status, pod restarts, and resource quotas.",
                "url": f"{self.public_url}/d/autoheal-k8s-cluster/autoheal-k8s-cluster?orgId=1&refresh=10s",
                "embed_url": f"{self.public_url}/d-solo/autoheal-k8s-cluster/autoheal-k8s-cluster?orgId=1&panelId=1&theme=dark",
            },
        ]
