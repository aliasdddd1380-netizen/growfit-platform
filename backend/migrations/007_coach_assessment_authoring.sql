-- Phase 04.5: auditable assessment authorship for student-owned records.
ALTER TABLE athlete_assessments ADD COLUMN created_by TEXT REFERENCES accounts(id);
ALTER TABLE athlete_assessments ADD COLUMN created_by_role TEXT CHECK(created_by_role IN ('coach','student') OR created_by_role IS NULL);
-- Existing rows were created by the student-only endpoint in previous releases.
UPDATE athlete_assessments SET created_by=student_id, created_by_role='student'
WHERE created_by IS NULL;
CREATE INDEX athlete_assessments_author ON athlete_assessments(created_by, created_at DESC);
-- Extend consent scopes without weakening the existing relationship foreign key.
CREATE TABLE athlete_grants_new (
 coach_id TEXT NOT NULL,
 student_id TEXT NOT NULL,
 scope TEXT NOT NULL CHECK(scope IN ('profile','assessments','assessment_write')),
 PRIMARY KEY(coach_id,student_id,scope),
 FOREIGN KEY(coach_id,student_id) REFERENCES coach_student_links(coach_id,student_id)
);
INSERT INTO athlete_grants_new(coach_id,student_id,scope)
 SELECT coach_id,student_id,scope FROM athlete_grants;
DROP TABLE athlete_grants;
ALTER TABLE athlete_grants_new RENAME TO athlete_grants;
