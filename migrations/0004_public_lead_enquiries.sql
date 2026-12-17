-- Public enquiries are leads, not customer accounts. Additive migration only.
PRAGMA foreign_keys = ON;

CREATE TABLE lead_enquiries (
  lead_id TEXT PRIMARY KEY,
  lead_ref TEXT NOT NULL UNIQUE,
  organization_id TEXT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  requested_service TEXT NOT NULL CHECK (requested_service IN (
    'CCTV installation',
    'Intruder alarm installation',
    'Electric fencing',
    'Razor wire installation',
    'Automatic gate installation',
    'Biometric access control',
    'Video intercom installation',
    'Solar and backup power systems',
    'Structured network cabling',
    'Google Business Profile setup',
    'Website design and development'
  )),
  customer_request TEXT NOT NULL,
  county TEXT NOT NULL,
  town TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'public-website',
  consent_to_contact INTEGER NOT NULL CHECK (consent_to_contact IN (0, 1)),
  follow_up_status TEXT NOT NULL DEFAULT 'New' CHECK (follow_up_status IN (
    'New', 'Contacted', 'Survey Requested', 'Survey Booked',
    'Survey Completed', 'Quote Prepared', 'Converted', 'Closed'
  )),
  email_notification_status TEXT NOT NULL DEFAULT 'pending_configuration' CHECK (
    email_notification_status IN ('pending_configuration', 'sent', 'partial', 'failed')
  ),
  email_notification_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_lead_enquiries_org_created
  ON lead_enquiries(organization_id, created_at DESC);
CREATE INDEX idx_lead_enquiries_followup
  ON lead_enquiries(organization_id, follow_up_status, created_at DESC);

CREATE TABLE public_lead_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  request_count INTEGER NOT NULL
);
