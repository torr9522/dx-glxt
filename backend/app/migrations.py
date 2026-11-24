import uuid

from sqlalchemy import Engine


SCHEMA_VERSION = 3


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
            current = 2

        if current < 3:
            routes_exists = cursor.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='routes'").fetchone()
            if routes_exists:
                route_columns = {row[1] for row in cursor.execute("PRAGMA table_info(routes)").fetchall()}
                cursor.execute("BEGIN IMMEDIATE")
                if "tags" not in route_columns:
                    cursor.execute("ALTER TABLE routes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'")
                cursor.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS route_people (
                      id VARCHAR(36) NOT NULL PRIMARY KEY, route_id VARCHAR(36) NOT NULL,
                      person_id VARCHAR(36) NOT NULL, notes TEXT NOT NULL DEFAULT '',
                      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
                      CONSTRAINT uq_route_person UNIQUE(route_id, person_id),
                      FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                      FOREIGN KEY(person_id) REFERENCES persons(id) ON DELETE RESTRICT
                    );
                    CREATE INDEX IF NOT EXISTS ix_route_people_route_id ON route_people(route_id);
                    CREATE INDEX IF NOT EXISTS ix_route_people_person_id ON route_people(person_id);
                    CREATE TABLE IF NOT EXISTS route_canvas_nodes (
                      id VARCHAR(36) NOT NULL PRIMARY KEY, route_id VARCHAR(36) NOT NULL,
                      endpoint_id VARCHAR(36) NOT NULL, x FLOAT NOT NULL DEFAULT 0,
                      y FLOAT NOT NULL DEFAULT 0, label_override VARCHAR(180) NOT NULL DEFAULT '',
                      display_json TEXT NOT NULL DEFAULT '{}', created_at DATETIME NOT NULL,
                      updated_at DATETIME NOT NULL,
                      FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                      FOREIGN KEY(endpoint_id) REFERENCES endpoints(id) ON DELETE RESTRICT
                    );
                    CREATE INDEX IF NOT EXISTS ix_route_canvas_nodes_route_id ON route_canvas_nodes(route_id);
                    CREATE INDEX IF NOT EXISTS ix_route_canvas_nodes_endpoint_id ON route_canvas_nodes(endpoint_id);
                    CREATE TABLE IF NOT EXISTS route_canvas_edges (
                      id VARCHAR(36) NOT NULL PRIMARY KEY, route_id VARCHAR(36) NOT NULL,
                      source_node_id VARCHAR(36) NOT NULL, target_node_id VARCHAR(36) NOT NULL,
                      connection_id VARCHAR(36) NOT NULL, label VARCHAR(180) NOT NULL DEFAULT '',
                      style_json TEXT NOT NULL DEFAULT '{}', created_at DATETIME NOT NULL,
                      updated_at DATETIME NOT NULL,
                      FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                      FOREIGN KEY(source_node_id) REFERENCES route_canvas_nodes(id) ON DELETE CASCADE,
                      FOREIGN KEY(target_node_id) REFERENCES route_canvas_nodes(id) ON DELETE CASCADE,
                      FOREIGN KEY(connection_id) REFERENCES connections(id) ON DELETE RESTRICT
                    );
                    CREATE INDEX IF NOT EXISTS ix_route_canvas_edges_route_id ON route_canvas_edges(route_id);
                    CREATE INDEX IF NOT EXISTS ix_route_canvas_edges_source_node_id ON route_canvas_edges(source_node_id);
                    CREATE INDEX IF NOT EXISTS ix_route_canvas_edges_target_node_id ON route_canvas_edges(target_node_id);
                    CREATE INDEX IF NOT EXISTS ix_route_canvas_edges_connection_id ON route_canvas_edges(connection_id);
                    CREATE TABLE IF NOT EXISTS info_cards (
                      id VARCHAR(36) NOT NULL PRIMARY KEY, route_id VARCHAR(36) NOT NULL,
                      anchor_type VARCHAR(24) NOT NULL DEFAULT 'route', node_id VARCHAR(36),
                      edge_id VARCHAR(36), endpoint_id VARCHAR(36), title VARCHAR(180) NOT NULL,
                      color VARCHAR(24) NOT NULL DEFAULT 'blue', description TEXT NOT NULL DEFAULT '',
                      fields_json TEXT NOT NULL DEFAULT '[]', position_x FLOAT, position_y FLOAT,
                      sort_order INTEGER NOT NULL DEFAULT 0, is_demo BOOLEAN NOT NULL DEFAULT 0,
                      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
                      FOREIGN KEY(route_id) REFERENCES routes(id) ON DELETE CASCADE,
                      FOREIGN KEY(node_id) REFERENCES route_canvas_nodes(id) ON DELETE CASCADE,
                      FOREIGN KEY(edge_id) REFERENCES route_canvas_edges(id) ON DELETE CASCADE,
                      FOREIGN KEY(endpoint_id) REFERENCES endpoints(id) ON DELETE CASCADE
                    );
                    CREATE INDEX IF NOT EXISTS ix_info_cards_route_id ON info_cards(route_id);
                    CREATE INDEX IF NOT EXISTS ix_info_cards_anchor_type ON info_cards(anchor_type);
                    CREATE INDEX IF NOT EXISTS ix_info_cards_node_id ON info_cards(node_id);
                    CREATE INDEX IF NOT EXISTS ix_info_cards_edge_id ON info_cards(edge_id);
                    CREATE INDEX IF NOT EXISTS ix_info_cards_endpoint_id ON info_cards(endpoint_id);
                    CREATE INDEX IF NOT EXISTS ix_info_cards_is_demo ON info_cards(is_demo);
                    """
                )
                now = "CURRENT_TIMESTAMP"
                assignments = cursor.execute(
                    "SELECT DISTINCT route_id, person_id FROM assignments WHERE route_id IS NOT NULL"
                ).fetchall()
                for route_id, person_id in assignments:
                    cursor.execute(
                        f"INSERT OR IGNORE INTO route_people(id,route_id,person_id,notes,created_at,updated_at) VALUES (?,?,?,'',{now},{now})",
                        (str(uuid.uuid4()), route_id, person_id),
                    )
                route_ids = [row[0] for row in cursor.execute("SELECT id FROM routes").fetchall()]
                for route_id in route_ids:
                    segments = cursor.execute(
                        "SELECT rc.connection_id,c.upstream_endpoint_id,c.downstream_endpoint_id "
                        "FROM route_connections rc JOIN connections c ON c.id=rc.connection_id "
                        "WHERE rc.route_id=? ORDER BY rc.position",
                        (route_id,),
                    ).fetchall()
                    node_ids: dict[str, str] = {}
                    for position, (connection_id, upstream_id, downstream_id) in enumerate(segments):
                        for endpoint_id, x in ((upstream_id, 100 + position * 220), (downstream_id, 300 + position * 220)):
                            if endpoint_id not in node_ids:
                                node_ids[endpoint_id] = str(uuid.uuid4())
                                cursor.execute(
                                    f"INSERT INTO route_canvas_nodes(id,route_id,endpoint_id,x,y,label_override,display_json,created_at,updated_at) VALUES (?,?,?,?,160,'','{{}}',{now},{now})",
                                    (node_ids[endpoint_id], route_id, endpoint_id, x),
                                )
                        cursor.execute(
                            f"INSERT INTO route_canvas_edges(id,route_id,source_node_id,target_node_id,connection_id,label,style_json,created_at,updated_at) VALUES (?,?,?,?,?,'','{{}}',{now},{now})",
                            (str(uuid.uuid4()), route_id, node_ids[upstream_id], node_ids[downstream_id], connection_id),
                        )
                cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (3)")
                connection.commit()
                violations = cursor.execute("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise RuntimeError(f"Foreign key check failed after v3 migration: {violations[:3]}")
            else:
                cursor.execute("INSERT OR IGNORE INTO schema_migrations(version) VALUES (3)")
                connection.commit()
            connection.commit()
    finally:
        connection.close()
