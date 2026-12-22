-- Expand accepted public lead services without losing existing enquiries.
-- SQLite requires rebuilding the table to change its requested_service CHECK constraint.
CREATE TABLE lead_enquiries_new (
 lead_id TEXT PRIMARY KEY,
 lead_ref TEXT NOT NULL UNIQUE,
 organization_id TEXT,
 customer_name TEXT NOT NULL,
 customer_phone TEXT NOT NULL,
 customer_email TEXT NOT NULL,
 requested_service TEXT NOT NULL CHECK (requested_service IN (
  'CCTV installation','Intruder alarm installation','Electric fencing','Razor wire installation',
  'Automatic gate installation','Biometric access control','Video intercom installation',
  'Solar and backup power systems','Structured network cabling','Google Business Profile setup',
  'Website design and development','CCTV maintenance','Access control and intercom maintenance',
  'Gate automation maintenance','Apartment security system maintenance','Security system repairs and upgrades'
 )),
 customer_request TEXT NOT NULL,
 county TEXT NOT NULL,
 town TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'public-guided-discovery',
 consent_to_contact INTEGER NOT NULL CHECK (consent_to_contact IN (0,1)),
 follow_up_status TEXT NOT NULL DEFAULT 'New' CHECK (follow_up_status IN ('New','Contacted','Survey Requested','Survey Booked','Survey Completed','Quote Prepared','Converted','Closed')),
 email_notification_status TEXT NOT NULL DEFAULT 'pending_configuration' CHECK (email_notification_status IN ('pending_configuration','sent','partial','failed')),
 email_notification_error TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
INSERT INTO lead_enquiries_new (
 lead_id,lead_ref,organization_id,customer_name,customer_phone,customer_email,
 requested_service,customer_request,county,town,source,consent_to_contact,
 follow_up_status,email_notification_status,email_notification_error,created_at,updated_at
)
SELECT lead_id,lead_ref,organization_id,customer_name,customer_phone,customer_email,
 requested_service,customer_request,county,town,source,consent_to_contact,
 follow_up_status,email_notification_status,email_notification_error,created_at,updated_at
FROM lead_enquiries;
DROP TABLE lead_enquiries;
ALTER TABLE lead_enquiries_new RENAME TO lead_enquiries;
CREATE INDEX idx_lead_enquiries_followup ON lead_enquiries(organization_id,follow_up_status,created_at DESC);
CREATE INDEX idx_lead_enquiries_org_created ON lead_enquiries(organization_id,created_at DESC);
