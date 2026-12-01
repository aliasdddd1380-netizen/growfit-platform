CREATE TABLE migration_imports (
 owner_id TEXT NOT NULL,
 snapshot_id TEXT NOT NULL,
 imported_revision INTEGER NOT NULL CHECK(imported_revision>=1),
 stats_json TEXT NOT NULL CHECK(json_valid(stats_json) AND json_type(stats_json)='object'),
 imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(owner_id,snapshot_id),
 FOREIGN KEY(owner_id,snapshot_id) REFERENCES private_documents(owner_id,document_id)
);
CREATE INDEX migration_imports_owner_time ON migration_imports(owner_id,imported_at DESC);
