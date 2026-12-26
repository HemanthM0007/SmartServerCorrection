import secrets
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import create_access_token, get_current_user, hash_password, verify_password
from app.database.session import get_db
from app.models.models import NotificationPreference, User
from app.schemas.schemas import (
    ForgotPasswordRequest,
    TokenResponse,
    UserLoginRequest,
    UserProfileUpdateRequest,
    UserRegisterRequest,
    UserResponse,
)
from app.services.audit_service import record_audit

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: UserRegisterRequest, request: Request, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    # First registered user becomes platform administrator; subsequent users get operator role
    is_first_user = db.query(User).count() == 0
    role = "admin" if is_first_user else "operator"

    user = User(
        full_name=payload.full_name.strip(),
        email=payload.email.lower(),
        hashed_password=hash_password(payload.password),
        role=role,
        job_title="Principal SRE" if is_first_user else "DevOps Engineer",
    )
    db.add(user)
    db.flush()
    db.add(NotificationPreference(user_id=user.id))

    record_audit(
        db=db,
        actor_email=user.email,
        action="auth.register",
        resource_type="user",
        resource_id=str(user.id),
        details=f"Registered new {role} account for {user.email}",
        user_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=str(user.id), role=user.role)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login_user(payload: UserLoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is deactivated.",
        )

    record_audit(
        db=db,
        actor_email=user.email,
        action="auth.login",
        resource_type="user",
        resource_id=str(user.id),
        details="User authenticated successfully via JWT",
        user_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    token = create_access_token(subject=str(user.id), role=user.role)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.post("/session", response_model=TokenResponse)
def get_or_create_workspace_session(db: Session = Depends(get_db)):
    if not get_settings().AUTO_LOGIN_ENABLED:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Automatic session login is disabled.")

    user = db.query(User).filter(User.is_active.is_(True)).order_by(User.id.asc()).first()
    if not user:
        user = User(
            full_name="Platform Administrator",
            email="admin@autoheal.local",
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            role="admin",
            job_title="Principal SRE",
        )
        db.add(user)
        db.flush()
        db.add(NotificationPreference(user_id=user.id))
        db.commit()
        db.refresh(user)

    token = create_access_token(subject=str(user.id), role=user.role)
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/profile", response_model=UserResponse)
def update_profile(
    payload: UserProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.job_title is not None:
        current_user.job_title = payload.job_title.strip()
    if payload.new_password:
        if not payload.current_password or not verify_password(payload.current_password, current_user.hashed_password):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        current_user.hashed_password = hash_password(payload.new_password)

    record_audit(
        db=db,
        actor_email=current_user.email,
        action="auth.profile.update",
        resource_type="user",
        resource_id=str(current_user.id),
        details="Updated profile settings",
        user_id=current_user.id,
    )
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    # Always return a generic message to avoid user enumeration
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if user:
        record_audit(
            db=db,
            actor_email=user.email,
            action="auth.password_reset_request",
            resource_type="user",
            resource_id=str(user.id),
            details="Password reset request logged (SMTP dispatch requires mail relay configuration).",
            user_id=user.id,
        )
        db.commit()
    return {
        "message": "If an account exists for that email address, password recovery instructions have been queued by your administrator."
    }
