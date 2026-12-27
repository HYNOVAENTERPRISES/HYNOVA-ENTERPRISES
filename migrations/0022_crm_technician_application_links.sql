-- Connect technician applications to unified CRM people and company records.
CREATE TABLE IF NOT EXISTS crm_contact_technician_applications (
  organization_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES crm_contacts(contact_id) ON DELETE CASCADE,
  application_ref TEXT NOT NULL,
  applicant_type TEXT NOT NULL CHECK(applicant_type IN ('INDIVIDUAL','COMPANY')),
  company_id TEXT REFERENCES crm_companies(company_id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(organization_id,application_ref),
  UNIQUE(organization_id,contact_id,application_ref)
);
CREATE INDEX IF NOT EXISTS idx_crm_contact_technician_apps_contact
  ON crm_contact_technician_applications(organization_id,contact_id,created_at DESC);
