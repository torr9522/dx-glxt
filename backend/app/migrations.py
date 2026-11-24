from sqlalchemy import Engine


SCHEMA_VERSION = 2


def run_migrations(engine: Engine) -> None:
    """Apply small, versioned SQLite migrations before ORM metadata is loaded."""
    if engine.dialect.name != "sqlite":
        return

    connection = engine.raw_connection()
    try:
        cursor = connection.cursor()
        cursor.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        )
        current = cursor.execute("SELECT COALESCE(MAX(version), 0) FROM schema_migrations").fetchone()[0]
        endpoints_exists = cursor.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='endpoints'"
        ).fetchone()

        if current < 2 and endpoints_exists:
            columns = {row[1]: row for row in cursor.execute("PRAGMA table_info(endpoints)").fetchall()}
            needs_rebuild = columns["port"][3] == 1 or columns["protocol"][3] == 1 or "split_mode" not in columns
            if needs_rebuild:
                connection.commit()
                cursor.execute("PRAGMA foreign_keys=OFF")
                cursor.execute("BEGIN IMMEDIATE")
                cursor.execute(
                    """
                    CREATE TABLE endpoints_new (
                        id VARCHAR(36) NOT NULL PRIMARY KEY,
                        host_id VARCHAR(36) NOT NULL,
                        port INTEGER,
                        protocol VARCHAR(16),
                        purpose VARCHAR(160) NOT NULL DEFAULT '',
                        service_name VARCHAR(160) NOT NULL DEFAULT '',
                        panel_id VARCHAR(36),
                        notes TEXT NOT NULL DEFAULT '',
                        status VARCHAR(24) NOT NULL DEFAULT 'active',
                        split_mode VARCHAR(24),
                        is_demo BOOLEAN NOT NULL DEFAULT 0,
                        created_at DATETIME NOT NULL,
                        updated_at DATETIME NOT NULL,
                        CONSTRAINT uq_endpoint_host_port_protocol UNIQUE (host_id, port, protocol),
                        FOREIGN KEY(host_id) REFERENCES hosts (id) ON DELETE RESTRICT,
                        FOREIGN KEY(panel_id) REFERENCES panels (id) ON DELETE RESTRICT
                    )
                    """
                )
                split_expression = "split_mode" if "split_mode" in columns else "NULL"
                cursor.execute(
                    f"""
                    INSERT INTO endpoints_new
                    (id, host_id, port, protocol, purpose, service_name, panel_id, notes, status, split_mode, is_demo, created_at, updated_at)
                    SELECT id, host_id, port, protocol, purpose, service_name, panel_id, notes, status,
                           {split_expression}, is_demo, created_at, updated_at
                    FROM endpoints
                    """
                )
                before_count = cursor.execute("SELECT COUNT(*) FROM endpoints").fetchone()[0]
                after_count = cursor.execute("SELECT COUNT(*) FROM endpoints_new").fetchone()[0]
                if before_count != after_count:
                    raise RuntimeError("Endpoint migration row count mismatch")
                cursor.execute("DROP TABLE endpoints")
                cursor.execute("ALTER TABLE endpoints_new RENAME TO endpoints")
                for name, column in (
                    ("ix_endpoints_is_demo", "is_demo"),
                    ("ix_endpoints_port", "port"),
                    ("ix_endpoints_status", "status"),
                    ("ix_endpoints_panel_id", "panel_id"),
                    ("ix_endpoints_host_id", "host_id"),
                ):
                    cursor.execute(f"CREATE INDEX {name} ON endpoints ({column})")
                cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (2)")
                connection.commit()
                cursor.execute("PRAGMA foreign_keys=ON")
                violations = cursor.execute("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise RuntimeError(f"Foreign key check failed after migration: {violations[:3]}")
            else:
                cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (2)")
                connection.commit()
        elif current < SCHEMA_VERSION:
            cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (?)", (SCHEMA_VERSION,))
            connection.commit()
    finally:
        connection.close()
