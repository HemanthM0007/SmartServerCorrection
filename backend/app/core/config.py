from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AutoHeal"
    APP_ENV: str = "development"
    DEBUG: bool = False
    SECRET_KEY: str = "autoheal-dev-secret-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    AUTO_LOGIN_ENABLED: bool = True

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    DATABASE_URL: str = "sqlite:///./autoheal_local.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    PROMETHEUS_URL: str = "http://localhost:9090"
    ALERTMANAGER_URL: str = "http://localhost:9093"
    GRAFANA_URL: str = "http://localhost:3001"
    GRAFANA_INTERNAL_URL: str = "http://localhost:3001"
    MONITORING_MODE: str = "demo"

    ANSIBLE_PLAYBOOKS_DIR: str = str(
        Path(__file__).resolve().parents[3] / "infrastructure" / "ansible" / "playbooks"
    )
    ANSIBLE_INVENTORY_FILE: str = str(
        Path(__file__).resolve().parents[3] / "infrastructure" / "ansible" / "inventory" / "hosts.ini"
    )
    ANSIBLE_ALLOW_LIVE_EXECUTION: bool = False

    DOCKER_HOST: str = ""
    KUBECONFIG: str = ""

    JENKINS_URL: str = "http://localhost:8080"
    JENKINS_USER: str = ""
    JENKINS_API_TOKEN: str = ""

    SELF_HEALING_ENABLED: bool = True
    SELF_HEALING_AUTO_MODE: bool = True
    SELF_HEALING_COOLDOWN_SECONDS: int = 300
    SELF_HEALING_MAX_RETRIES: int = 3

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
