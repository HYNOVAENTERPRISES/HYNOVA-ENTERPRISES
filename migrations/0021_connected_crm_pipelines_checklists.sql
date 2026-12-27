-- Connected CRM pipelines and solution checklists.
-- Tenant-scoped configuration and execution records; existing source records remain authoritative.
CREATE TABLE IF NOT EXISTS crm_pipelines (
  pipeline_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK(entity_type IN ('lead','technician_application','quote','project','supplier')),
  description TEXT,
  is_system INTEGER NOT NULL DEFAULT 0 CHECK(is_system IN (0,1)),
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id, entity_type)
);
CREATE TABLE IF NOT EXISTS crm_pipeline_stages (
  stage_id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL REFERENCES crm_pipelines(pipeline_id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  colour TEXT NOT NULL DEFAULT '#BB0D15',
  source_status TEXT,
  is_won INTEGER NOT NULL DEFAULT 0 CHECK(is_won IN (0,1)),
  is_lost INTEGER NOT NULL DEFAULT 0 CHECK(is_lost IN (0,1)),
  created_at TEXT NOT NULL,
  UNIQUE(pipeline_id, name),
  UNIQUE(pipeline_id, position)
);
CREATE INDEX IF NOT EXISTS idx_crm_pipeline_stages_order ON crm_pipeline_stages(organization_id,pipeline_id,position);
CREATE TABLE IF NOT EXISTS crm_pipeline_item_assignments (
  assignment_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  pipeline_id TEXT NOT NULL REFERENCES crm_pipelines(pipeline_id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  assigned_to_user_id TEXT REFERENCES users(user_id),
  assigned_by_user_id TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id,pipeline_id,entity_type,entity_id)
);
CREATE TABLE IF NOT EXISTS crm_checklist_templates (
  template_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  service_type TEXT NOT NULL,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(organization_id,service_type,name)
);
CREATE TABLE IF NOT EXISTS crm_checklist_template_items (
  template_item_id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES crm_checklist_templates(template_id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  default_department TEXT,
  default_priority TEXT NOT NULL DEFAULT 'Normal' CHECK(default_priority IN ('Low','Normal','High','Urgent')),
  dependency_template_item_id TEXT REFERENCES crm_checklist_template_items(template_item_id),
  created_at TEXT NOT NULL,
  UNIQUE(template_id,position)
);
CREATE TABLE IF NOT EXISTS crm_checklist_instances (
  checklist_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  template_id TEXT REFERENCES crm_checklist_templates(template_id),
  entity_type TEXT NOT NULL CHECK(entity_type IN ('contact','lead','technician_application','quote','project','job')),
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Completed','Cancelled')),
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_checklist_instances_entity ON crm_checklist_instances(organization_id,entity_type,entity_id);
CREATE TABLE IF NOT EXISTS crm_checklist_items (
  checklist_item_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  checklist_id TEXT NOT NULL REFERENCES crm_checklist_instances(checklist_id) ON DELETE CASCADE,
  template_item_id TEXT REFERENCES crm_checklist_template_items(template_item_id),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Blocked','Completed','Cancelled')),
  priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Low','Normal','High','Urgent')),
  assigned_to_user_id TEXT REFERENCES users(user_id),
  department TEXT,
  starts_at TEXT,
  due_at TEXT,
  completed_at TEXT,
  evidence_url TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(user_id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_crm_checklist_items_assignee ON crm_checklist_items(organization_id,assigned_to_user_id,status,due_at);
