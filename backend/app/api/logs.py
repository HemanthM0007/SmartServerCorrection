from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database.session import get_db
from app.models.models import AuditLog, SystemLog, User
from app.schemas.schemas import AuditLogResponse, SystemLogResponse

router = APIRouter(prefix="/api", tags=["Logs & Audit"])


@router.get("/logs", response_model=List[SystemLogResponse])
def list_system_logs(
    severity: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(SystemLog)
    if severity and severity != "all":
        q = q.filter(SystemLog.severity == severity)
    if source and source != "all":
        q = q.filter(SystemLog.source == source)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            (SystemLog.message.ilike(term))
            | (SystemLog.server_name.ilike(term))
            | (SystemLog.component.ilike(term))
        )
    if date_from:
        try:
            dt = datetime.fromisoformat(date_from)
            q = q.filter(SystemLog.timestamp >= dt)
        except ValueError:
            pass
    return q.order_by(SystemLog.timestamp.desc()).limit(limit).all()


@router.get("/audit-logs", response_model=List[AuditLogResponse])
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
