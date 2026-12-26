from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.session import get_db
from app.models.models import User
from app.monitoring.anomaly_engine import analyze_infrastructure_anomalies

router = APIRouter(prefix="/api/insights", tags=["AI Anomaly Insights"])


@router.get("/anomalies")
def get_anomaly_insights(
    environment: Optional[str] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return analyze_infrastructure_anomalies(db, environment=environment or "all")


@router.post("/analyze")
def run_anomaly_analysis(
    environment: Optional[str] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return analyze_infrastructure_anomalies(db, environment=environment or "all")
