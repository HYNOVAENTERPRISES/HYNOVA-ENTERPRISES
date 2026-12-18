-- Track technician applicant confirmations and HYNOVA notifications independently.
-- Additive only; existing application records and aggregate notification fields are preserved.
ALTER TABLE technician_applications ADD COLUMN business_email_status TEXT NOT NULL DEFAULT 'pending_configuration'
  CHECK (business_email_status IN ('pending_configuration','sent','failed'));
ALTER TABLE technician_applications ADD COLUMN business_email_error TEXT;
ALTER TABLE technician_applications ADD COLUMN customer_email_status TEXT NOT NULL DEFAULT 'pending_configuration'
  CHECK (customer_email_status IN ('pending_configuration','sent','failed'));
ALTER TABLE technician_applications ADD COLUMN customer_email_error TEXT;
