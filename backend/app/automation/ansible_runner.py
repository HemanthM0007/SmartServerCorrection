import shutil
import subprocess
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Optional
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.models import AutomationExecution, AutomationPlaybook, Server
from app.services.audit_service import append_system_log, record_audit

settings = get_settings()

SAFE_EXTRA_VAR_KEYS = {"service_name", "container_name", "release_version"}


def _sanitize_extra_vars(extra_vars: Optional[Dict[str, str]]) -> Dict[str, str]:
    if not extra_vars:
        return {}
    sanitized = {}
    for k, v in extra_vars.items():
        if k in SAFE_EXTRA_VAR_KEYS and isinstance(v, str):
            # Strip unsafe characters; allow only safe identifiers
            clean = "".join(ch for ch in v if ch.isalnum() or ch in "._-")
            if clean:
                sanitized[k] = clean[:80]
    return sanitized


def execute_validated_playbook(
    db: Session,
    playbook: AutomationPlaybook,
    target_server: Server,
    triggered_by: str,
    trigger_source: str = "manual",
    extra_vars: Optional[Dict[str, str]] = None,
    user_id: Optional[int] = None,
) -> AutomationExecution:
    """
    Execute a predefined, validated Ansible playbook against an authorized server.
    Never accepts arbitrary shell commands or unvalidated paths.
    """
    playbooks_dir = Path(settings.ANSIBLE_PLAYBOOKS_DIR).resolve()
    playbook_path = (playbooks_dir / playbook.playbook_file).resolve()

    # Path traversal guard
    if playbooks_dir not in playbook_path.parents or not playbook_path.exists():
        raise ValueError(f"Validated playbook file '{playbook.playbook_file}' was not found on disk.")

    if target_server.environment not in (playbook.allowed_environments or []):
        raise PermissionError(
            f"Playbook '{playbook.slug}' is not authorized for environment '{target_server.environment}'."
        )

    exec_code = f"EXE-{uuid.uuid4().hex[:6].upper()}"
    started_at = datetime.now(timezone.utc)
    safe_vars = _sanitize_extra_vars(extra_vars)

    ansible_bin = shutil.which("ansible-playbook")
    can_run_live = (
        settings.ANSIBLE_ALLOW_LIVE_EXECUTION
        and bool(ansible_bin)
        and not target_server.is_demo
    )

    execution = AutomationExecution(
        execution_code=exec_code,
        playbook_id=playbook.id,
        playbook_name=playbook.name,
        target_server=target_server.hostname,
        triggered_by=triggered_by,
        trigger_source=trigger_source,
        execution_mode="live" if can_run_live else "simulated",
        status="running",
        logs="",
        started_at=started_at,
    )
    db.add(execution)
    db.flush()

    t0 = time.perf_counter()
    if can_run_live and ansible_bin:
        cmd = [
            ansible_bin,
            "-i",
            settings.ANSIBLE_INVENTORY_FILE,
            str(playbook_path),
            "--limit",
            target_server.hostname,
        ]
        for k, v in safe_vars.items():
            cmd.extend(["-e", f"{k}={v}"])
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=90,
                shell=False,
            )
            status = "success" if proc.returncode == 0 else "failed"
            output_logs = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
        except subprocess.TimeoutExpired:
            status = "failed"
            output_logs = "ERROR: Playbook execution timed out after 90 seconds."
        except Exception as exc:
            status = "failed"
            output_logs = f"ERROR: Failed to run ansible-playbook: {exc}"
    else:
        # Clearly labeled simulated dry-run execution when live Ansible is disabled or target is demo
        mode_reason = (
            "target server is in Demo Mode"
            if target_server.is_demo
            else "ANSIBLE_ALLOW_LIVE_EXECUTION is disabled or ansible-playbook binary is unavailable"
        )
        vars_line = f"extra_vars={safe_vars}" if safe_vars else "extra_vars={}"
        output_logs = (
            f"[SIMULATED ANSIBLE EXECUTION - {mode_reason}]\n"
            f"PLAYBOOK: {playbook.playbook_file} | TARGET: {target_server.hostname} ({target_server.ip_address})\n"
            f"PARAMETERS: {vars_line}\n"
            f"TASK [Gathering Facts] *********************************************************\n"
            f"ok: [{target_server.hostname}]\n"
            f"TASK [{playbook.name}] *********************************************************\n"
            f"changed: [{target_server.hostname}] => {{\"changed\": true, \"status\": \"completed\"}}\n"
            f"TASK [Verify post-execution host state] ****************************************\n"
            f"ok: [{target_server.hostname}]\n"
            f"PLAY RECAP *********************************************************************\n"
            f"{target_server.hostname:28} : ok=3    changed=1    unreachable=0    failed=0\n"
        )
        status = "success"

    duration = round(max(0.4, time.perf_counter() - t0), 2)
    completed_at = datetime.now(timezone.utc)

    execution.status = status
    execution.duration_seconds = duration
    execution.logs = output_logs
    execution.completed_at = completed_at

    playbook.last_executed_at = completed_at
    playbook.last_status = status
    playbook.last_duration_seconds = duration

    append_system_log(
        db=db,
        source="ansible",
        server_name=target_server.hostname,
        component=playbook.playbook_file,
        severity="info" if status == "success" else "error",
        message=f"[{execution.execution_mode.upper()}] Playbook '{playbook.name}' finished with status={status} in {duration}s.",
        metadata_json={"execution_code": exec_code, "mode": execution.execution_mode},
        is_demo=target_server.is_demo,
    )
    record_audit(
        db=db,
        actor_email=triggered_by,
        action="automation.playbook.execute",
        resource_type="automation_playbook",
        resource_id=playbook.slug,
        details=f"Executed '{playbook.name}' on {target_server.hostname} ({execution.execution_mode}) -> {status}",
        user_id=user_id,
        status=status,
    )
    db.commit()
    db.refresh(execution)
    return execution
