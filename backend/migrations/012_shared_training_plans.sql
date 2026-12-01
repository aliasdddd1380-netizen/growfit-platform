CREATE TABLE shared_training_plans (
 id TEXT PRIMARY KEY NOT NULL,
 coach_id TEXT NOT NULL REFERENCES accounts(id),
 student_id TEXT NOT NULL REFERENCES accounts(id),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object'),
 status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent','seen')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 seen_at TEXT,
 FOREIGN KEY(coach_id,student_id) REFERENCES coach_student_links(coach_id,student_id)
);
CREATE INDEX shared_plans_student_idx ON shared_training_plans(student_id,created_at DESC);
CREATE INDEX shared_plans_coach_idx ON shared_training_plans(coach_id,created_at DESC);
