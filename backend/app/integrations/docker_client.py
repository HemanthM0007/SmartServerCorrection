from typing import Any, Dict, List
import docker

from app.core.config import get_settings

settings = get_settings()

DEMO_CONTAINERS = [
    {
        "id": "c7a1f09b2d11",
        "name": "autoheal-api-gateway",
        "image": "autoheal/api:v2.4.1",
        "status": "running",
        "health": "healthy",
        "cpu_percent": 14.2,
        "memory_mb": 412.5,
        "server": "prod-api-01",
        "uptime": "18d 4h",
        "is_demo": True,
    },
    {
        "id": "b4e8d21a9c03",
        "name": "worker-billing-7c9f",
        "image": "autoheal/billing-worker:v1.9.0",
        "status": "running",
        "health": "healthy",
        "cpu_percent": 38.6,
        "memory_mb": 890.1,
        "server": "prod-app-02",
        "uptime": "9d 11h",
        "is_demo": True,
    },
    {
        "id": "9f22c81e4a77",
        "name": "postgres-primary",
        "image": "postgres:16-alpine",
        "status": "running",
        "health": "healthy",
        "cpu_percent": 19.4,
        "memory_mb": 2048.0,
        "server": "prod-db-01",
        "uptime": "42d 2h",
        "is_demo": True,
    },
    {
        "id": "5d19b77c3e20",
        "name": "prometheus-metrics",
        "image": "prom/prometheus:v2.55.1",
        "status": "running",
        "health": "healthy",
        "cpu_percent": 11.8,
        "memory_mb": 640.4,
        "server": "prod-api-01",
        "uptime": "30d 7h",
        "is_demo": True,
    },
    {
        "id": "2a04e55f1d88",
        "name": "redis-session-cache",
        "image": "redis:7-alpine",
        "status": "running",
        "health": "healthy",
        "cpu_percent": 6.1,
        "memory_mb": 256.8,
        "server": "prod-cache-01",
        "uptime": "50d 1h",
        "is_demo": True,
    },
    {
        "id": "1c83f10a6b42",
        "name": "legacy-report-exporter",
        "image": "autoheal/exporter:v1.1.2",
        "status": "exited",
        "health": "unhealthy",
        "cpu_percent": 0.0,
        "memory_mb": 0.0,
        "server": "stg-worker-01",
        "uptime": "stopped",
        "is_demo": True,
    },
]


class DockerIntegrationClient:
    def _get_client(self):
        if settings.DOCKER_HOST:
            return docker.DockerClient(base_url=settings.DOCKER_HOST, timeout=2.5)
        return docker.from_env(timeout=2.5)

    def get_status(self) -> Dict[str, Any]:
        try:
            client = self._get_client()
            info = client.info()
            return {
                "connected": True,
                "mode": "live",
                "containers_running": info.get("ContainersRunning", 0),
                "containers_stopped": info.get("ContainersStopped", 0),
                "server_version": info.get("ServerVersion", "unknown"),
            }
        except Exception as exc:
            return {
                "connected": False,
                "mode": "demo",
                "error": str(exc),
                "containers_running": sum(1 for c in DEMO_CONTAINERS if c["status"] == "running"),
                "containers_stopped": sum(1 for c in DEMO_CONTAINERS if c["status"] != "running"),
            }

    def list_containers(self, force_demo: bool = False) -> Dict[str, Any]:
        if not force_demo:
            try:
                client = self._get_client()
                items = []
                for c in client.containers.list(all=True):
                    state = c.attrs.get("State", {})
                    health_obj = state.get("Health", {})
                    health = health_obj.get("Status") or ("healthy" if c.status == "running" else "stopped")
                    items.append({
                        "id": c.short_id,
                        "name": c.name,
                        "image": c.image.tags[0] if c.image.tags else c.image.short_id,
                        "status": c.status,
                        "health": health,
                        "cpu_percent": 0.0,
                        "memory_mb": 0.0,
                        "server": "local-docker-host",
                        "uptime": state.get("StartedAt", "")[:19],
                        "is_demo": False,
                    })
                return {"mode": "live", "connected": True, "containers": items}
            except Exception:
                pass
        return {"mode": "demo", "connected": False, "containers": DEMO_CONTAINERS}

    def restart_container(self, container_id_or_name: str, force_demo: bool = False) -> Dict[str, Any]:
        if not force_demo:
            try:
                client = self._get_client()
                container = client.containers.get(container_id_or_name)
                container.restart(timeout=10)
                return {
                    "success": True,
                    "mode": "live",
                    "container": container.name,
                    "message": f"Container '{container.name}' restarted via Docker Engine API.",
                }
            except Exception as exc:
                if not force_demo:
                    # Fall through to demo simulation only if container matches demo inventory
                    pass
                last_err = str(exc)
        else:
            last_err = ""

        for c in DEMO_CONTAINERS:
            if c["id"] == container_id_or_name or c["name"] == container_id_or_name:
                c["status"] = "running"
                c["health"] = "healthy"
                c["cpu_percent"] = 12.4
                c["memory_mb"] = 284.0
                c["uptime"] = "just now"
                return {
                    "success": True,
                    "mode": "demo",
                    "container": c["name"],
                    "message": f"[DEMO] Simulated restart of container '{c['name']}' completed.",
                }
        return {
            "success": False,
            "mode": "demo",
            "container": container_id_or_name,
            "message": f"Container '{container_id_or_name}' not found ({last_err or 'demo mode'}).",
        }
