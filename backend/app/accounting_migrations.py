from decimal import Decimal

from sqlalchemy import Engine

from .accounting_database import AccountingBase
from .accounting_rates import FIXED_CNY_RATES, estimate_cny
from . import accounting_models  # noqa: F401


ACCOUNTING_SCHEMA_VERSION = 5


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
        schema_three_applied = connection.exec_driver_sql(
            "SELECT COUNT(*) FROM accounting_schema_migrations WHERE version = 3"
        ).scalar_one()
        if not schema_three_applied:
            resources = connection.exec_driver_sql(
                "SELECT id, purchase_amount, currency FROM resources"
            ).all()
            for resource_id, purchase_amount, currency in resources:
                normalized = (currency or "").strip().upper()
                if normalized and normalized not in FIXED_CNY_RATES:
                    normalized = "USD"
                amount = Decimal(str(purchase_amount)) if purchase_amount is not None else None
                estimated = estimate_cny(amount, normalized)
                connection.exec_driver_sql(
                    "UPDATE resources SET currency = ?, estimated_cny = ? WHERE id = ?",
                    (normalized, format(estimated, ".2f") if estimated is not None else None, resource_id),
                )
        connection.exec_driver_sql(
            "INSERT OR IGNORE INTO accounting_schema_migrations(version) VALUES (3)"
        )
        if "contact" not in columns:
            connection.exec_driver_sql(
                "ALTER TABLE resources ADD COLUMN contact VARCHAR(500)"
            )
        connection.exec_driver_sql(
            "INSERT OR IGNORE INTO accounting_schema_migrations(version) VALUES (4)"
        )
        for column in ("compute_spec", "disk_spec", "server_location", "traffic_spec"):
            if column not in columns:
                connection.exec_driver_sql(
                    f"ALTER TABLE resources ADD COLUMN {column} TEXT"
                )
        connection.exec_driver_sql(
            "INSERT OR IGNORE INTO accounting_schema_migrations(version) VALUES (?)",
            (ACCOUNTING_SCHEMA_VERSION,),
        )
