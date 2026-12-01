-- Phase 4.2: query support for paginated and date-ordered assessment history.
CREATE INDEX athlete_assessments_student_date ON athlete_assessments(student_id, date(json_extract(payload, '$.date')) DESC, created_at DESC);
