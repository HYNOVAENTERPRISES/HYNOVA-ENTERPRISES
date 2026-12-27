-- Link each website enquiry to the single CRM contact representing that person.
-- Multiple enquiries may belong to the same contact; preserve each enquiry as its own pipeline item.
CREATE TABLE IF NOT EXISTS crm_contact_enquiries (
  organization_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES crm_contacts(contact_id) ON DELETE CASCADE,
  lead_ref TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, lead_ref),
  UNIQUE (organization_id, contact_id, lead_ref)
);
CREATE INDEX IF NOT EXISTS idx_crm_contact_enquiries_contact
  ON crm_contact_enquiries(organization_id, contact_id, created_at DESC);
