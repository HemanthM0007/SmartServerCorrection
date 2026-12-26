from typing import Any, Dict, List, Optional
import httpx

from app.core.config import get_settings

settings = get_settings()


class PrometheusClient:
    """Async/sync Prometheus HTTP API v1 client for Node Exporter & cAdvisor metrics."""

    def __init__(self, base_url: Optional[str] = None):
        self.base_url = (base_url or settings.PROMETHEUS_URL).rstrip("/")

    def check_health(self) -> Dict[str, Any]:
        try:
            with httpx.Client(timeout=2.5, trust_env=False) as client:
                resp = client.get(f"{self.base_url}/-/healthy")
                if resp.status_code == 200:
                    targets_resp = client.get(f"{self.base_url}/api/v1/targets")
                    active_targets = 0
                    if targets_resp.status_code == 200:
                        data = targets_resp.json().get("data", {})
                        active_targets = len(data.get("activeTargets", []))
                    return {
                        "connected": True,
                        "status": "healthy",
                        "url": self.base_url,
                        "active_targets": active_targets,
                    }
        except Exception as exc:
            return {
                "connected": False,
                "status": "unreachable",
                "url": self.base_url,
                "error": str(exc),
                "active_targets": 0,
            }
        return {
            "connected": False,
            "status": "unhealthy",
            "url": self.base_url,
            "active_targets": 0,
        }

    def query_instant(self, promql: str) -> List[Dict[str, Any]]:
        try:
            with httpx.Client(timeout=3.0, trust_env=False) as client:
                resp = client.get(f"{self.base_url}/api/v1/query", params={"query": promql})
                if resp.status_code == 200:
                    payload = resp.json()
                    if payload.get("status") == "success":
                        return payload.get("data", {}).get("result", [])
        except Exception:
            return []
        return []

    def fetch_live_host_metrics(self) -> Dict[str, Dict[str, float]]:
        """Query Node Exporter metrics keyed by instance."""
        queries = {
            "cpu_usage": '100 - (avg by(instance) (irate(node_cpu_seconds_total{mode="idle"}[2m])) * 100)',
            "ram_usage": '(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100',
            "disk_usage": '(1 - (node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})) * 100',
            "network_in_mbps": '(rate(node_network_receive_bytes_total{device!="lo"}[1m]) * 8) / 1000000',
            "network_out_mbps": '(rate(node_network_transmit_bytes_total{device!="lo"}[1m]) * 8) / 1000000',
        }
        per_instance: Dict[str, Dict[str, float]] = {}
        for metric_key, promql in queries.items():
            results = self.query_instant(promql)
            for item in results:
                instance = item.get("metric", {}).get("instance", "unknown")
                val_pair = item.get("value", [0, "0"])
                try:
                    val = round(float(val_pair[1]), 2)
                except (ValueError, TypeError, IndexError):
                    val = 0.0
                per_instance.setdefault(instance, {})[metric_key] = max(0.0, val)
        return per_instance

    def fetch_live_container_metrics(self) -> List[Dict[str, Any]]:
        """Query cAdvisor container CPU and memory metrics."""
        cpu_results = self.query_instant(
            'sum by (name) (rate(container_cpu_usage_seconds_total{name!=""}[1m])) * 100'
        )
        mem_results = self.query_instant(
            'sum by (name) (container_memory_working_set_bytes{name!=""}) / 1024 / 1024'
        )
        containers: Dict[str, Dict[str, Any]] = {}
        for item in cpu_results:
            name = item.get("metric", {}).get("name")
            if not name:
                continue
            containers.setdefault(name, {"name": name, "cpu_percent": 0.0, "memory_mb": 0.0})
            try:
                containers[name]["cpu_percent"] = round(float(item["value"][1]), 2)
            except (ValueError, TypeError, IndexError):
                pass
        for item in mem_results:
            name = item.get("metric", {}).get("name")
            if not name:
                continue
            containers.setdefault(name, {"name": name, "cpu_percent": 0.0, "memory_mb": 0.0})
            try:
                containers[name]["memory_mb"] = round(float(item["value"][1]), 2)
            except (ValueError, TypeError, IndexError):
                pass
        return list(containers.values())
