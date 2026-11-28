import re
import uuid

from sqlalchemy import Engine


SCHEMA_VERSION = 7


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
        if current < 3:
            routes_exists = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='routes'"
            ).fetchone()
            if routes_exists:
                route_columns = {row[1] for row in cursor.execute("PRAGMA table_info(routes)").fetchall()}
                for name, definition in (
                    ("expires_on", "DATE"),
                    ("tags", "TEXT NOT NULL DEFAULT ''"),
                    ("source", "VARCHAR(180) NOT NULL DEFAULT ''"),
                    ("split_mode", "VARCHAR(24)"),
                    ("extra_data", "TEXT NOT NULL DEFAULT '{}'"),
                ):
                    if name not in route_columns:
                        cursor.execute(f"ALTER TABLE routes ADD COLUMN {name} {definition}")
                cursor.executescript(
                    """
                    CREATE INDEX IF NOT EXISTS ix_routes_expires_on ON routes (expires_on);
                    CREATE TABLE IF NOT EXISTS route_steps (
                        id VARCHAR(36) NOT NULL PRIMARY KEY,
                        route_id VARCHAR(36) NOT NULL,
                        position INTEGER NOT NULL,
                        role VARCHAR(24) NOT NULL DEFAULT 'other',
                        label VARCHAR(180) NOT NULL DEFAULT '',
                        host_id VARCHAR(36),
                        endpoint_id VARCHAR(36),
                        address VARCHAR(255) NOT NULL DEFAULT '',
                        domain VARCHAR(255) NOT NULL DEFAULT '',
                        port INTEGER,
                        protocol VARCHAR(16),
                        panel_id VARCHAR(36),
                        aliases TEXT NOT NULL DEFAULT '',
                        notes TEXT NOT NULL DEFAULT '',
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        CONSTRAINT uq_route_step_position UNIQUE (route_id, position),
                        FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                        FOREIGN KEY(host_id) REFERENCES hosts(id) ON DELETE RESTRICT,
                        FOREIGN KEY(endpoint_id) REFERENCES endpoints(id) ON DELETE RESTRICT,
                        FOREIGN KEY(panel_id) REFERENCES panels(id) ON DELETE RESTRICT
                    );
                    CREATE INDEX IF NOT EXISTS ix_route_steps_route_id ON route_steps (route_id);
                    CREATE INDEX IF NOT EXISTS ix_route_steps_role ON route_steps (role);
                    CREATE INDEX IF NOT EXISTS ix_route_steps_host_id ON route_steps (host_id);
                    CREATE INDEX IF NOT EXISTS ix_route_steps_endpoint_id ON route_steps (endpoint_id);
                    CREATE INDEX IF NOT EXISTS ix_route_steps_port ON route_steps (port);
                    CREATE INDEX IF NOT EXISTS ix_route_steps_panel_id ON route_steps (panel_id);
                    CREATE TABLE IF NOT EXISTS route_people (
                        id VARCHAR(36) NOT NULL PRIMARY KEY,
                        route_id VARCHAR(36) NOT NULL,
                        person_id VARCHAR(36) NOT NULL,
                        notes TEXT NOT NULL DEFAULT '',
                        CONSTRAINT uq_route_person UNIQUE (route_id, person_id),
                        FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                        FOREIGN KEY(person_id) REFERENCES persons(id) ON DELETE RESTRICT
                    );
                    CREATE INDEX IF NOT EXISTS ix_route_people_route_id ON route_people (route_id);
                    CREATE INDEX IF NOT EXISTS ix_route_people_person_id ON route_people (person_id);
                    """
                )
                route_ids = [row[0] for row in cursor.execute("SELECT id FROM routes").fetchall()]
                for route_id in route_ids:
                    has_steps = cursor.execute(
                        "SELECT 1 FROM route_steps WHERE route_id=? LIMIT 1", (route_id,)
                    ).fetchone()
                    if has_steps:
                        continue
                    segments = cursor.execute(
                        """
                        SELECT rc.position,
                               ue.id, uh.id, uh.name, uh.role, uh.address, uh.aliases, ue.port, ue.protocol, ue.panel_id, ue.notes,
                               de.id, dh.id, dh.name, dh.role, dh.address, dh.aliases, de.port, de.protocol, de.panel_id, de.notes
                        FROM route_connections rc
                        JOIN connections c ON c.id=rc.connection_id
                        JOIN endpoints ue ON ue.id=c.upstream_endpoint_id
                        JOIN hosts uh ON uh.id=ue.host_id
                        JOIN endpoints de ON de.id=c.downstream_endpoint_id
                        JOIN hosts dh ON dh.id=de.host_id
                        WHERE rc.route_id=?
                        ORDER BY rc.position
                        """,
                        (route_id,),
                    ).fetchall()
                    nodes = []
                    if segments:
                        first = segments[0]
                        nodes.append(first[1:11])
                        nodes.extend(segment[11:21] for segment in segments)
                    for position, node in enumerate(nodes):
                        endpoint_id, host_id, label, role, address, aliases, port, protocol, panel_id, notes = node
                        cursor.execute(
                            """
                            INSERT INTO route_steps
                            (id, route_id, position, role, label, host_id, endpoint_id, address, domain,
                             port, protocol, panel_id, aliases, notes, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                            """,
                            (str(uuid.uuid4()), route_id, position, role or "other", label or "", host_id,
                             endpoint_id, address or "", port, protocol, panel_id, aliases or "", notes or ""),
                        )
                route_assignments = cursor.execute(
                    "SELECT route_id, person_id, notes FROM assignments WHERE route_id IS NOT NULL"
                ).fetchall()
                for route_id, person_id, notes in route_assignments:
                    cursor.execute(
                        "INSERT OR IGNORE INTO route_people(id, route_id, person_id, notes) VALUES (?, ?, ?, ?)",
                        (str(uuid.uuid4()), route_id, person_id, notes or ""),
                    )
            cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (3)")
            connection.commit()
        if current < 4:
            route_steps_exists = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='route_steps'"
            ).fetchone()
            if route_steps_exists:
                cursor.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS route_split_outputs (
                        id VARCHAR(36) NOT NULL PRIMARY KEY,
                        route_id VARCHAR(36) NOT NULL,
                        position INTEGER NOT NULL,
                        landing_position INTEGER,
                        label VARCHAR(180) NOT NULL DEFAULT '',
                        host_id VARCHAR(36),
                        endpoint_id VARCHAR(36),
                        address VARCHAR(255) NOT NULL DEFAULT '',
                        domain VARCHAR(255) NOT NULL DEFAULT '',
                        port INTEGER,
                        protocol VARCHAR(16),
                        panel_id VARCHAR(36),
                        aliases TEXT NOT NULL DEFAULT '',
                        notes TEXT NOT NULL DEFAULT '',
                        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        CONSTRAINT uq_route_split_output_position UNIQUE (route_id, position),
                        FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                        FOREIGN KEY(host_id) REFERENCES hosts(id) ON DELETE RESTRICT,
                        FOREIGN KEY(endpoint_id) REFERENCES endpoints(id) ON DELETE RESTRICT,
                        FOREIGN KEY(panel_id) REFERENCES panels(id) ON DELETE RESTRICT
                    );
                    CREATE INDEX IF NOT EXISTS ix_route_split_outputs_route_id ON route_split_outputs (route_id);
                    CREATE INDEX IF NOT EXISTS ix_route_split_outputs_host_id ON route_split_outputs (host_id);
                    CREATE INDEX IF NOT EXISTS ix_route_split_outputs_endpoint_id ON route_split_outputs (endpoint_id);
                    CREATE INDEX IF NOT EXISTS ix_route_split_outputs_port ON route_split_outputs (port);
                    CREATE INDEX IF NOT EXISTS ix_route_split_outputs_panel_id ON route_split_outputs (panel_id);
                    """
                )
                route_ids = [row[0] for row in cursor.execute("SELECT id FROM routes").fetchall()]
                existing_output_count = cursor.execute("SELECT COUNT(*) FROM route_split_outputs").fetchone()[0]
                migrated_count = 0
                for route_id in route_ids:
                    rows = cursor.execute(
                        """
                        SELECT id, position, role, label, host_id, endpoint_id, address, domain,
                               port, protocol, panel_id, aliases, notes, created_at, updated_at
                        FROM route_steps WHERE route_id=? ORDER BY position
                        """,
                        (route_id,),
                    ).fetchall()
                    base_rows = [row for row in rows if row[2] != "exit"]
                    exit_rows = [row for row in rows if row[2] == "exit"]
                    new_positions = {row[1]: position for position, row in enumerate(base_rows)}
                    for output_position, row in enumerate(exit_rows):
                        preceding_landings = [base for base in base_rows if base[2] == "landing" and base[1] < row[1]]
                        landing_position = new_positions[max(preceding_landings, key=lambda value: value[1])[1]] if preceding_landings else None
                        cursor.execute(
                            """
                            INSERT INTO route_split_outputs
                            (id, route_id, position, landing_position, label, host_id, endpoint_id,
                             address, domain, port, protocol, panel_id, aliases, notes, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (row[0], route_id, output_position, landing_position, *row[3:]),
                        )
                        migrated_count += 1
                    if exit_rows:
                        cursor.execute("DELETE FROM route_steps WHERE route_id=? AND role='exit'", (route_id,))
                        for position, row in enumerate(base_rows):
                            cursor.execute("UPDATE route_steps SET position=? WHERE id=?", (-(position + 1), row[0]))
                        for position, row in enumerate(base_rows):
                            cursor.execute("UPDATE route_steps SET position=? WHERE id=?", (position, row[0]))
                if existing_output_count + migrated_count != cursor.execute("SELECT COUNT(*) FROM route_split_outputs").fetchone()[0]:
                    raise RuntimeError("Split output migration row count mismatch")
            cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (4)")
            connection.commit()
            violations = cursor.execute("PRAGMA foreign_key_check").fetchall()
            if violations:
                raise RuntimeError(f"Foreign key check failed after split output migration: {violations[:3]}")
        if current < 5:
            for table in ("route_steps", "route_split_outputs"):
                exists = cursor.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
                ).fetchone()
                if not exists:
                    continue
                columns = {row[1] for row in cursor.execute(f"PRAGMA table_info({table})").fetchall()}
                for name, definition in (
                    ("protocol_type", "VARCHAR(160) NOT NULL DEFAULT ''"),
                    ("transport", "VARCHAR(32)"),
                    ("panel_name", "VARCHAR(160) NOT NULL DEFAULT ''"),
                ):
                    if name not in columns:
                        cursor.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
                cursor.execute(
                    f"""UPDATE {table}
                    SET transport=CASE protocol
                        WHEN 'tcp' THEN 'TCP'
                        WHEN 'tcp_udp' THEN 'TCP+UDP'
                        ELSE protocol
                    END
                    WHERE transport IS NULL AND protocol IS NOT NULL"""
                )
                cursor.execute(
                    f"""UPDATE {table}
                    SET panel_name=COALESCE((SELECT name FROM panels WHERE panels.id={table}.panel_id), '')
                    WHERE panel_name='' AND panel_id IS NOT NULL"""
                )
                note_rows = cursor.execute(
                    f"SELECT id, notes, protocol_type FROM {table} WHERE notes!=''"
                ).fetchall()
                for row_id, notes, protocol_type in note_rows:
                    match = re.fullmatch(r"协议：([^\r\n]+)", notes.strip())
                    if match and not protocol_type:
                        cursor.execute(
                            f"UPDATE {table} SET protocol_type=?, notes='' WHERE id=?",
                            (match.group(1).strip(), row_id),
                        )
            cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (5)")
            connection.commit()
            violations = cursor.execute("PRAGMA foreign_key_check").fetchall()
            if violations:
                raise RuntimeError(f"Foreign key check failed after route field migration: {violations[:3]}")
        if current < 6:
            routes_exists = cursor.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='routes'"
            ).fetchone()
            if routes_exists:
                columns = {row[1] for row in cursor.execute("PRAGMA table_info(routes)").fetchall()}
                if "sort_order" not in columns:
                    cursor.execute("ALTER TABLE routes ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0")
                route_ids = [
                    row[0]
                    for row in cursor.execute(
                        "SELECT id FROM routes ORDER BY updated_at DESC, name ASC"
                    ).fetchall()
                ]
                for position, route_id in enumerate(route_ids, start=1):
                    cursor.execute(
                        "UPDATE routes SET sort_order=? WHERE id=?",
                        (position * 1000, route_id),
                    )
                cursor.execute("CREATE INDEX IF NOT EXISTS ix_routes_sort_order ON routes (sort_order)")
            cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (6)")
            connection.commit()
            violations = cursor.execute("PRAGMA foreign_key_check").fetchall()
            if violations:
                raise RuntimeError(f"Foreign key check failed after route order migration: {violations[:3]}")
        if current < 7:
            cursor.executescript(
                """
                CREATE TABLE IF NOT EXISTS ip_identities (
                    id VARCHAR(36) NOT NULL PRIMARY KEY,
                    ip_address VARCHAR(45) NOT NULL,
                    server_name VARCHAR(160) NOT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                );
                CREATE UNIQUE INDEX IF NOT EXISTS ix_ip_identities_ip_address
                    ON ip_identities (ip_address);
                CREATE INDEX IF NOT EXISTS ix_ip_identities_server_name
                    ON ip_identities (server_name);
                """
            )
            cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (7)")
            connection.commit()
            violations = cursor.execute("PRAGMA foreign_key_check").fetchall()
            if violations:
                raise RuntimeError(f"Foreign key check failed after IP identity migration: {violations[:3]}")
    finally:
        connection.close()
