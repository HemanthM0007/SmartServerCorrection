from typing import Any, Dict, Optional
import httpx

from app.core.config import get_settings

settings = get_settings()


class JenkinsIntegrationClient:
    def __init__(self, base_url: Optional[str] = None):
        self.base_url = (base_url or settings.JENKINS_URL).rstrip("/")

    def _auth(self):
        if settings.JENKINS_USER and settings.JENKINS_API_TOKEN:
            return (settings.JENKINS_USER, settings.JENKINS_API_TOKEN)
        return None

    def get_status(self) -> Dict[str, Any]:
        try:
            with httpx.Client(timeout=2.5, trust_env=False) as client:
                resp = client.get(f"{self.base_url}/api/json", auth=self._auth())
                if resp.status_code in (200, 403):
                    return {
                        "connected": True,
                        "mode": "live",
                        "url": self.base_url,
                        "authenticated": resp.status_code == 200,
                    }
        except Exception as exc:
            return {
                "connected": False,
                "mode": "demo",
                "url": self.base_url,
                "error": str(exc),
            }
        return {"connected": False, "mode": "demo", "url": self.base_url}

    def trigger_job(self, job_name: str, branch: str = "main") -> Dict[str, Any]:
        auth = self._auth()
        if not auth:
            return {
                "live_triggered": False,
                "mode": "demo",
                "message": "Jenkins credentials not configured; recorded simulated pipeline execution.",
            }
        try:
            with httpx.Client(timeout=5.0, trust_env=False) as client:
                crumb_headers = {}
                crumb_resp = client.get(f"{self.base_url}/crumbIssuer/api/json", auth=auth)
                if crumb_resp.status_code == 200:
                    c_data = crumb_resp.json()
                    crumb_headers[c_data["crumbRequestField"]] = c_data["crumb"]

                resp = client.post(
                    f"{self.base_url}/job/{job_name}/buildWithParameters",
                    params={"BRANCH": branch},
                    headers=crumb_headers,
                    auth=auth,
                )
                if resp.status_code in (200, 201, 202):
                    return {
                        "live_triggered": True,
                        "mode": "live",
                        "message": f"Triggered Jenkins job '{job_name}' (branch: {branch}).",
                    }
                return {
                    "live_triggered": False,
                    "mode": "demo",
                    "message": f"Jenkins returned HTTP {resp.status_code}; fallback recorded in demo mode.",
                }
        except Exception as exc:
            return {
                "live_triggered": False,
                "mode": "demo",
                "message": f"Jenkins unreachable ({exc}); recorded simulated pipeline execution.",
            }
