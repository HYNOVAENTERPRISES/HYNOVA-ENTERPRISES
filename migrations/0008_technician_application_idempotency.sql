-- Idempotency for public technician application submissions.
-- Repeated submissions with the same client-generated key resolve to the original record.
ALTER TABLE technician_applications ADD COLUMN submission_key TEXT;
CREATE UNIQUE INDEX idx_technician_applications_submission_key
  ON technician_applications(submission_key)
  WHERE submission_key IS NOT NULL;
