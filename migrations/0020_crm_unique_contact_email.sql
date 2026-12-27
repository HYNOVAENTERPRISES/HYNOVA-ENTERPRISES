-- Email is the canonical, tenant-scoped identity for CRM contacts.
-- Empty emails remain permitted for legacy/imported records, but any populated primary email is unique.
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_contacts_org_primary_email
  ON crm_contacts(organization_id, lower(trim(email)))
  WHERE email IS NOT NULL AND trim(email) <> '';

-- Additional addresses will be attached to the same contact profile in a follow-up UI/API change.
CREATE TABLE IF NOT EXISTS crm_contact_emails (
  email_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  contact_id TEXT NOT NULL REFERENCES crm_contacts(contact_id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK(is_primary IN (0,1)),
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  UNIQUE(organization_id, email_normalized)
);
CREATE INDEX IF NOT EXISTS idx_crm_contact_emails_contact
  ON crm_contact_emails(organization_id, contact_id);

-- Prevent an alternate address from colliding with another contact's primary address.
CREATE TRIGGER IF NOT EXISTS trg_crm_contact_email_no_primary_collision
BEFORE INSERT ON crm_contact_emails
WHEN EXISTS (
  SELECT 1 FROM crm_contacts c
  WHERE c.organization_id=NEW.organization_id
    AND lower(trim(c.email))=NEW.email_normalized
    AND c.contact_id<>NEW.contact_id
)
BEGIN
  SELECT RAISE(ABORT, 'Email address already belongs to another contact');
END;

CREATE TRIGGER IF NOT EXISTS trg_crm_primary_email_no_alternate_collision
BEFORE UPDATE OF email ON crm_contacts
WHEN NEW.email IS NOT NULL AND trim(NEW.email)<>''
 AND EXISTS (
   SELECT 1 FROM crm_contact_emails e
   WHERE e.organization_id=NEW.organization_id
     AND e.email_normalized=lower(trim(NEW.email))
     AND e.contact_id<>NEW.contact_id
 )
BEGIN
  SELECT RAISE(ABORT, 'Email address already belongs to another contact');
END;
