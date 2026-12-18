ALTER TABLE technician_applications ADD COLUMN email_normalized TEXT;
ALTER TABLE technician_applications ADD COLUMN id_type TEXT
  CHECK (id_type IS NULL OR id_type IN ('NATIONAL_ID','PASSPORT'));
ALTER TABLE technician_applications ADD COLUMN id_hash TEXT;
ALTER TABLE technician_applications ADD COLUMN id_last4 TEXT;
ALTER TABLE technician_applications ADD COLUMN id_country TEXT;
ALTER TABLE technician_applications ADD COLUMN identity_review_status TEXT NOT NULL
  DEFAULT 'NOT_REQUIRED'
  CHECK (identity_review_status IN ('NOT_REQUIRED','DUPLICATE_PENDING_REVIEW','REVIEWED'));
ALTER TABLE technician_applications ADD COLUMN duplicate_of_application_ref TEXT;

UPDATE technician_applications
SET email_normalized = lower(trim(email))
WHERE application_ref = 'HYN-TECH-2026-91CDE38A';

UPDATE technician_applications
SET identity_review_status = 'DUPLICATE_PENDING_REVIEW',
    duplicate_of_application_ref = 'HYN-TECH-2026-91CDE38A'
WHERE application_ref <> 'HYN-TECH-2026-91CDE38A'
  AND lower(trim(email)) = 'okwembajoshua4@gmail.com';

CREATE UNIQUE INDEX idx_technician_applications_email_normalized
ON technician_applications(email_normalized)
WHERE email_normalized IS NOT NULL;
