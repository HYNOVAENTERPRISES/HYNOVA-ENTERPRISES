-- Customer-facing email history for each genuine website enquiry status transition.
-- Preview-first. This migration is additive and does not alter Production data.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS website_enquiry_status_notifications (
  notification_id TEXT PRIMARY KEY,
  lead_ref TEXT NOT NULL,
  previous_status TEXT NOT NULL CHECK (previous_status IN (
    'New', 'Contacted', 'Survey Requested', 'Survey Booked',
    'Survey Completed', 'Quote Prepared', 'Converted', 'Closed'
  )),
  new_status TEXT NOT NULL CHECK (new_status IN (
    'New', 'Contacted', 'Survey Requested', 'Survey Booked',
    'Survey Completed', 'Quote Prepared', 'Converted', 'Closed'
  )),
  idempotency_key TEXT,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  delivery_status TEXT NOT NULL CHECK (
    delivery_status IN ('pending', 'sent', 'failed', 'pending_configuration')
  ),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT,
  triggered_at TEXT NOT NULL,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (previous_status <> new_status),
  FOREIGN KEY (lead_ref) REFERENCES lead_enquiries(lead_ref)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_website_enquiry_status_notifications_idempotency
  ON website_enquiry_status_notifications(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_website_enquiry_status_notifications_delivery
  ON website_enquiry_status_notifications(delivery_status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_website_enquiry_status_notifications_lead
  ON website_enquiry_status_notifications(lead_ref, triggered_at DESC);
