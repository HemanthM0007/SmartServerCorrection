from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.automation.ansible_runner import execute_validated_playbook
from app.core.security import get_current_user, require_roles
from app.database.session import get_db
from app.models.models import AutomationExecution, AutomationPlaybook, Server, User
from app.schemas.schemas import (
    AutomationExecuteRequest,
    AutomationExecutionResponse,
    AutomationPlaybookResponse,
)

router = APIRouter(prefix="/api/automation", tags=["Ansible Automation"])


@router.get("/playbooks", response_model=List[AutomationPlaybookResponse])
def list_playbooks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(AutomationPlaybook).order_by(AutomationPlaybook.id.asc()).all()


@router.post("/execute", response_model=AutomationExecutionResponse)
def execute_playbook(
    payload: AutomationExecuteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "operator")),
):
    playbook = (
        db.query(AutomationPlaybook)
        .filter(AutomationPlaybook.slug == payload.playbook_slug, AutomationPlaybook.is_enabled.is_(True))
        .first()
    )
    if not playbook:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Validated playbook not found or disabled.",
        )

    if playbook.requires_confirmation and not payload.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirmation is required before executing this operational playbook.",
        )

    target_server = db.query(Server).filter(Server.hostname == payload.target_server).first()
    if not target_server:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Target server '{payload.target_server}' is not in authorized inventory.",
        )

    try:
        execution = execute_validated_playbook(
            db=db,
            playbook=playbook,
            target_server=target_server,
            triggered_by=current_user.email,
            trigger_source="manual",
            extra_vars=payload.extra_vars,
            user_id=current_user.id,
        )
        return execution
    except PermissionError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.get("/history", response_model=List[AutomationExecutionResponse])
def get_automation_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(AutomationExecution).order_by(AutomationExecution.started_at.desc()).limit(100).all()
