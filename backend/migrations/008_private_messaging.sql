-- Phase 04.6: private, consent-gated coach/student messaging.
-- Preserve existing profile/assessment grants while adding the independent messages scope.
CREATE TABLE athlete_grants_v8 (
 coach_id TEXT NOT NULL,
 student_id TEXT NOT NULL,
 scope TEXT NOT NULL CHECK(scope IN ('profile','assessments','assessment_write','messages')),
 PRIMARY KEY(coach_id,student_id,scope),
 FOREIGN KEY(coach_id,student_id) REFERENCES coach_student_links(coach_id,student_id)
);
INSERT INTO athlete_grants_v8(coach_id,student_id,scope)
 SELECT coach_id,student_id,scope FROM athlete_grants;
DROP TABLE athlete_grants;
ALTER TABLE athlete_grants_v8 RENAME TO athlete_grants;

CREATE TABLE coach_student_messages (
 id TEXT PRIMARY KEY NOT NULL,
 coach_id TEXT NOT NULL,
 student_id TEXT NOT NULL,
 sender_id TEXT NOT NULL REFERENCES accounts(id),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 read_at TEXT,
 FOREIGN KEY(coach_id,student_id) REFERENCES coach_student_links(coach_id,student_id),
 CHECK(sender_id=coach_id OR sender_id=student_id)
);
CREATE INDEX coach_student_messages_thread ON coach_student_messages(coach_id,student_id,created_at DESC,id DESC);
CREATE INDEX coach_student_messages_unread ON coach_student_messages(coach_id,student_id,read_at,sender_id);
