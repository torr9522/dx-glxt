from sqlalchemy import Engine

from .accounting_database import AccountingBase
from . import accounting_models  # noqa: F401


ACCOUNTING_SCHEMA_VERSION = 2


def run_accounting_migrations(engine: Engine) -> None:
    """Maintain an independent migration history for the accounting database."""
    AccountingBase.metadata.create_all(engine)
    if engine.dialect.name != "sqlite":
        return
    with engine.begin() as connection:
        connection.exec_driver_sql(
            "CREATE TABLE IF NOT EXISTS accounting_schema_migrations "
            "(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        )
        connection.exec_driver_sql(
            "INSERT OR IGNORE INTO accounting_schema_migrations(version) VALUES (1)"
        )
        columns = {
            row[1]
            for row in connection.exec_driver_sql("PRAGMA table_info(resources)").all()
        }
        if "estimated_cny" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE resources ADD COLUMN estimated_cny NUMERIC(14, 2)"
            )
        connection.exec_driver_sql(
            "INSERT OR IGNORE INTO accounting_schema_migrations(version) VALUES (?)",
            (ACCOUNTING_SCHEMA_VERSION,),
        )
