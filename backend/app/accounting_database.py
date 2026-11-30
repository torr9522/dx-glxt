import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker


ACCOUNTING_DATA_DIR = Path(os.getenv("LINEATLAS_DATA_DIR", Path(__file__).resolve().parents[2] / "data"))
ACCOUNTING_DATA_DIR.mkdir(parents=True, exist_ok=True)
ACCOUNTING_DB_PATH = ACCOUNTING_DATA_DIR / "accounting.db"
ACCOUNTING_DATABASE_URL = os.getenv("LINEATLAS_ACCOUNTING_DATABASE_URL", f"sqlite:///{ACCOUNTING_DB_PATH}")


class AccountingBase(DeclarativeBase):
    pass


accounting_engine = create_engine(
    ACCOUNTING_DATABASE_URL,
    connect_args={"check_same_thread": False} if ACCOUNTING_DATABASE_URL.startswith("sqlite") else {},
)


@event.listens_for(accounting_engine, "connect")
def enable_accounting_sqlite_foreign_keys(dbapi_connection, _connection_record):
    if ACCOUNTING_DATABASE_URL.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


AccountingSessionLocal = sessionmaker(bind=accounting_engine, autoflush=False, expire_on_commit=False)


def get_accounting_db():
    db = AccountingSessionLocal()
    try:
        yield db
    finally:
        db.close()
