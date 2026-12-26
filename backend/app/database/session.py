import logging
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


def _build_engine():
    url = settings.DATABASE_URL
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {"connect_timeout": 2}
    eng = create_engine(url, connect_args=connect_args, pool_pre_ping=True)

    if not url.startswith("sqlite"):
        try:
            with eng.connect() as conn:
                conn.execute(text("SELECT 1"))
            return eng
        except OperationalError as exc:
            logger.warning("Primary PostgreSQL database unreachable (%s). Falling back to SQLite (autoheal_local.db).", exc)
            eng.dispose()
            return create_engine(
                "sqlite:///./autoheal_local.db",
                connect_args={"check_same_thread": False},
                pool_pre_ping=True,
            )
    return eng


engine = _build_engine()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
