CREATE TABLE accounts (
 id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL COLLATE NOCASE UNIQUE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('coach','student')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 disabled_at TEXT,
 UNIQUE(id,role)
);
CREATE TABLE coach_student_links (
 coach_id TEXT NOT NULL,
 student_id TEXT NOT NULL,
 coach_role TEXT NOT NULL DEFAULT 'coach' CHECK(coach_role='coach'),
 student_role TEXT NOT NULL DEFAULT 'student' CHECK(student_role='student'),
 status TEXT NOT NULL CHECK(status IN ('pending','active','revoked')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(coach_id,student_id),
 FOREIGN KEY(coach_id,coach_role) REFERENCES accounts(id,role),
 FOREIGN KEY(student_id,student_role) REFERENCES accounts(id,role),
 CHECK(coach_id<>student_id)
);
CREATE INDEX links_student_idx ON coach_student_links(student_id,status);
-- Transitional private documents; domain normalization follows data mapping.
CREATE TABLE private_documents (
 owner_id TEXT NOT NULL REFERENCES accounts(id),
 document_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('profile','training_plan','nutrition_plan','corrective_plan','workout_log','weight_log','diet_log','business','class','message','assessment','hydration','legacy_import')),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object'),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(owner_id,document_id)
);
CREATE INDEX docs_kind_idx ON private_documents(owner_id,kind);
