-- Preserve the authenticated staff member responsible for each enquiry status transition.
-- Additive: existing notification events remain valid with a NULL actor.
ALTER TABLE website_enquiry_status_notifications
  ADD COLUMN actor_user_id TEXT REFERENCES users(user_id);
