-- HYNOVA CRM foundation: tenant-scoped contacts, tasks, activity, inbox and workflow metadata.
-- Existing customer records remain in tenant_records; these tables enrich and link them without rewriting legacy JSON.
CREATE TABLE IF NOT EXISTS crm_companies (
  company_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  domain TEXT,
  phone TEXT,
  email TEXT,
  industry TEXT,
  website TEXT,
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_companies_tenant_name ON crm_companies(organization_id, name);
CREATE TABLE IF NOT EXISTS crm_contacts (
  contact_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  customer_record_id TEXT,
  company_id TEXT REFERENCES crm_companies(company_id),
  first_name TEXT NOT NULL,
  last_name TEXT,
  email TEXT,
  phone TEXT,
  lifecycle_stage TEXT NOT NULL DEFAULT 'Lead',
  source TEXT,
  owner_user_id TEXT REFERENCES users(user_id),
  custom_fields_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id, customer_record_id)
);
CREATE INDEX IF NOT EXISTS idx_crm_contacts_tenant_name ON crm_contacts(organization_id, last_name, first_name);
CREATE INDEX IF NOT EXISTS idx_crm_contacts_tenant_email ON crm_contacts(organization_id, email);
CREATE INDEX IF NOT EXISTS idx_crm_contacts_tenant_phone ON crm_contacts(organization_id, phone);
CREATE TABLE IF NOT EXISTS crm_tags (
  tag_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  colour TEXT NOT NULL DEFAULT '#BB0D15',
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  UNIQUE(organization_id, name)
);
CREATE TABLE IF NOT EXISTS crm_contact_tags (
  contact_id TEXT NOT NULL REFERENCES crm_contacts(contact_id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES crm_tags(tag_id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(contact_id, tag_id)
);
CREATE TABLE IF NOT EXISTS crm_custom_fields (
  field_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('contact','company','task')),
  field_key TEXT NOT NULL,
  label TEXT NOT NULL,
  field_type TEXT NOT NULL CHECK(field_type IN ('text','number','date','select','checkbox','url')),
  options_json TEXT NOT NULL DEFAULT '[]',
  required INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  UNIQUE(organization_id, entity_type, field_key)
);
CREATE TABLE IF NOT EXISTS crm_tasks (
  task_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Waiting','Completed','Cancelled')),
  priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Low','Normal','High','Urgent')),
  due_at TEXT,
  related_contact_id TEXT REFERENCES crm_contacts(contact_id),
  related_customer_id TEXT,
  related_lead_ref TEXT,
  assigned_to_user_id TEXT REFERENCES users(user_id),
  created_by TEXT NOT NULL REFERENCES users(user_id),
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_tenant_status_due ON crm_tasks(organization_id, status, due_at);
CREATE INDEX IF NOT EXISTS idx_crm_tasks_assignee ON crm_tasks(organization_id, assigned_to_user_id, status);
CREATE TABLE IF NOT EXISTS crm_activities (
  activity_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('contact','company','lead','task','project')),
  entity_id TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT,
  visibility TEXT NOT NULL DEFAULT 'internal' CHECK(visibility IN ('internal','customer')),
  actor_user_id TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_activities_entity ON crm_activities(organization_id, entity_type, entity_id, created_at DESC);
CREATE TABLE IF NOT EXISTS crm_conversations (
  conversation_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  contact_id TEXT REFERENCES crm_contacts(contact_id),
  customer_record_id TEXT,
  channel TEXT NOT NULL CHECK(channel IN ('internal','email','whatsapp','phone','web')),
  subject TEXT,
  status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','Pending','Resolved','Archived')),
  assigned_to_user_id TEXT REFERENCES users(user_id),
  last_message_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_conversations_inbox ON crm_conversations(organization_id, status, last_message_at DESC);
CREATE TABLE IF NOT EXISTS crm_messages (
  message_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES crm_conversations(conversation_id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK(direction IN ('inbound','outbound','internal')),
  channel TEXT NOT NULL CHECK(channel IN ('internal','email','whatsapp','phone','web')),
  body TEXT NOT NULL,
  provider_message_id TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'internal' CHECK(delivery_status IN ('internal','queued','sent','delivered','failed','received')),
  sender_user_id TEXT REFERENCES users(user_id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_messages_conversation ON crm_messages(organization_id, conversation_id, created_at);
CREATE TABLE IF NOT EXISTS crm_automation_rules (
  rule_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  conditions_json TEXT NOT NULL DEFAULT '{}',
  actions_json TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 0,
  requires_approval INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crm_notifications (
  notification_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  recipient_user_id TEXT NOT NULL REFERENCES users(user_id),
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_notifications_user ON crm_notifications(organization_id, recipient_user_id, read_at, created_at DESC);
CREATE TABLE IF NOT EXISTS crm_stage_history (
  history_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_stage_history_entity ON crm_stage_history(organization_id, entity_type, entity_id, created_at DESC);
