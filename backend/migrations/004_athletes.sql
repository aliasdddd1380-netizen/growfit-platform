CREATE TABLE athlete_profiles (
 student_id TEXT PRIMARY KEY REFERENCES accounts(id),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object'),
 revision INTEGER NOT NULL CHECK(revision>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE athlete_assessments (
 id TEXT PRIMARY KEY,
 student_id TEXT NOT NULL REFERENCES accounts(id),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object'),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX athlete_assessments_student ON athlete_assessments(student_id,created_at);
CREATE TABLE athlete_grants (
 coach_id TEXT NOT NULL,
 student_id TEXT NOT NULL,
 scope TEXT NOT NULL CHECK(scope IN ('profile','assessments')),
 PRIMARY KEY(coach_id,student_id,scope),
 FOREIGN KEY(coach_id,student_id) REFERENCES coach_student_links(coach_id,student_id)
);
