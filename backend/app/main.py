import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    auth,
    automation,
    dashboard,
    deployments,
    incidents,
    insights,
    integrations,
    logs,
    monitoring,
    notifications,
    recovery,
    reports,
    servers,
    webhooks,
)
from app.core.config import get_settings
from app.core.security import decode_token
from app.database.seed import seed_database
from app.database.session import Base, SessionLocal, engine
from app.monitoring.demo_simulator import advance_demo_metrics
from app.monitoring.prometheus_client import PrometheusClient
from app.models.models import IntegrationConfig

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="AutoHeal DevOps Platform API",
    description="Intelligent Self-Healing Server Management and DevOps Automation Platform (Predict. Detect. Recover.)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(servers.router)
app.include_router(monitoring.router)
app.include_router(insights.router)
app.include_router(incidents.router)
app.include_router(automation.router)
app.include_router(recovery.router)
app.include_router(deployments.router)
app.include_router(integrations.router)
app.include_router(logs.router)
app.include_router(reports.router)
app.include_router(notifications.router)
app.include_router(webhooks.router)


@app.get("/health", tags=["Health"])
def health_check():
    return {"status": "healthy", "service": "autoheal-backend", "version": "1.0.0"}


@app.websocket("/ws/monitoring")
async def websocket_monitoring(
    websocket: WebSocket,
    token: str = Query(default=""),
    environment: str = Query(default="all"),
):
    if not token:
        await websocket.close(code=4001)
        return
    try:
        decode_token(token)
    except Exception:
        await websocket.close(code=4001)
        return

    await websocket.accept()
    try:
        while True:
            db = SessionLocal()
            try:
                cfg = db.query(IntegrationConfig).filter(IntegrationConfig.key == "prometheus").first()
                mode = (cfg.config_json or {}).get("mode", "demo") if cfg else "demo"
                prom = PrometheusClient()
                prom_health = prom.check_health()

                if mode == "live" and prom_health.get("connected"):
                    host_metrics = prom.fetch_live_host_metrics()
                    containers = prom.fetch_live_container_metrics()
                    payload = {
                        "mode": "live",
                        "is_demo_data": False,
                        "prometheus_connected": True,
                        "prometheus_instances": host_metrics,
                        "containers": containers,
                    }
                else:
                    snapshots = advance_demo_metrics(db, environment=environment)
                    payload = {
                        "mode": "demo",
                        "is_demo_data": True,
                        "prometheus_connected": prom_health.get("connected", False),
                        "servers": snapshots,
                    }
            finally:
                db.close()

            await websocket.send_json(payload)
            await asyncio.sleep(4)
    except WebSocketDisconnect:
        return
    except Exception:
        return
