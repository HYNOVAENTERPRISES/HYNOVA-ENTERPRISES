export type HynovaRole = 'OWNER' | 'ADMIN' | 'FOUNDER' | 'EXECUTIVE' | 'OPERATIONS' | 'DISPATCH' | 'FINANCE' | 'SALES' | 'CUSTOMER' | 'TECHNICIAN' | 'SUPPLIER' | 'PARTNER';

export type HynovaPermission =
  | 'workspace.view'
  | 'dashboard.company'
  | 'enquiries.view' | 'enquiries.manage'
  | 'customers.view' | 'customers.manage'
  | 'quotes.view' | 'quotes.prepare' | 'quotes.approve'
  | 'costs.view' | 'margins.view'
  | 'projects.view' | 'projects.manage'
  | 'jobs.view_assigned' | 'jobs.manage_dispatch'
  | 'invoices.view' | 'invoices.manage'
  | 'payments.view' | 'payments.reconcile'
  | 'technicians.view' | 'technicians.manage'
  | 'team.invite' | 'roles.assign'
  | 'audit.view' | 'system.configure'
  | 'payroll.view';

const rolePermissions: Record<HynovaRole, readonly HynovaPermission[]> = {
  FOUNDER: ['workspace.view','dashboard.company','enquiries.view','projects.view'],
  OWNER: ['workspace.view','dashboard.company','enquiries.view','enquiries.manage','customers.view','customers.manage','quotes.view','quotes.prepare','quotes.approve','costs.view','margins.view','projects.view','projects.manage','jobs.manage_dispatch','invoices.view','invoices.manage','payments.view','payments.reconcile','technicians.view','technicians.manage','team.invite','roles.assign','audit.view','system.configure','payroll.view'],
  ADMIN: ['workspace.view','dashboard.company','enquiries.view','enquiries.manage','customers.view','customers.manage','quotes.view','quotes.prepare','quotes.approve','projects.view','projects.manage','jobs.manage_dispatch','invoices.view','technicians.view','technicians.manage','team.invite','roles.assign','audit.view','system.configure'],
  EXECUTIVE: ['workspace.view','dashboard.company','enquiries.view','quotes.view','projects.view','invoices.view'],
  OPERATIONS: ['workspace.view','enquiries.view','enquiries.manage','customers.view','customers.manage','quotes.view','quotes.prepare','projects.view','projects.manage','technicians.view','technicians.manage'],
  DISPATCH: ['workspace.view','jobs.view_assigned','jobs.manage_dispatch','projects.view'],
  FINANCE: ['workspace.view','dashboard.company','quotes.view','costs.view','margins.view','projects.view','invoices.view','invoices.manage','payments.view','payments.reconcile'],
  SALES: ['workspace.view','enquiries.view','enquiries.manage','customers.view','customers.manage','quotes.view','quotes.prepare','projects.view'],
  CUSTOMER: ['workspace.view','quotes.view','invoices.view','payments.view'],
  TECHNICIAN: ['workspace.view','jobs.view_assigned'],
  SUPPLIER: ['workspace.view'],
  PARTNER: ['workspace.view']
};

export const hasHynovaPermission = (role: string | null | undefined, permission: HynovaPermission): boolean =>
  Boolean(role && (role === 'OWNER' || role === 'ADMIN' || role === 'FOUNDER'
    ? rolePermissions[role as HynovaRole]?.includes(permission)
    : rolePermissions[role as HynovaRole]?.includes(permission)));

export const getHynovaPermissions = (role: string | null | undefined): HynovaPermission[] =>
  role && role in rolePermissions ? [...rolePermissions[role as HynovaRole]] : [];

const sensitiveCostKeys = /cost|margin|markup|profit|contribution|payroll|salary|compensation|supplierprice|unitprice|directcost|upfrontcost|hardware|labour|vat|raw_json|bom/i;
const sensitiveCustomerKeys = /phone|email|address|nationalid|idnumber|personal|contact/i;
const sensitivePaymentKeys = /^(payment|deposit|paid|escrow|invoice_amount|amount_kes|balance_due)/i;

export const shapeWorkspaceCollections = (
  role: string,
  userId: string,
  email: string | null,
  source: Record<string, unknown[]>
): Record<string, unknown[]> => {
  const allowed = new Set(getHynovaPermissions(role));
  const output: Record<string, unknown[]> = {};
  const collectionPermission: Record<string, HynovaPermission> = {
    customers: 'customers.view', jobs: 'projects.view', siteSurveys: 'projects.view',
    technicians: 'technicians.view', quotes: 'quotes.view', dispatches: 'jobs.view_assigned',
    orders: 'payments.view', signoffs: 'projects.view', payments: 'payments.view',
    maintenance: 'projects.view', warranties: 'projects.view', support: 'enquiries.view'
  };
  for (const [collection, records] of Object.entries(source)) {
    const permission = collectionPermission[collection];
    if (!permission || !allowed.has(permission)) { output[collection] = []; continue; }
    let selected = records;
    if (role === 'DISPATCH' || role === 'TECHNICIAN') {
      selected = records.filter((record) => {
        if (!record || typeof record !== 'object') return false;
        const item = record as Record<string, unknown>;
        return [item.assignedUserId, item.assignedToUserId, item.technicianUserId, item.assignedEmail]
          .some((value) => typeof value === 'string' && [userId, email || ''].includes(value));
      });
    }
    output[collection] = selected.map((record) => {
      if (!record || typeof record !== 'object' || Array.isArray(record)) return record;
      const safe = { ...(record as Record<string, unknown>) };
      if (!allowed.has('payments.view')) {
        for (const key of Object.keys(safe)) if (sensitivePaymentKeys.test(key)) delete safe[key];
      }
      if (!allowed.has('costs.view')) {
        for (const key of Object.keys(safe)) if (sensitiveCostKeys.test(key)) delete safe[key];
      }
      if (role === 'EXECUTIVE' || role === 'FOUNDER') {
        for (const key of Object.keys(safe)) {
          if (sensitiveCustomerKeys.test(key) && !['customerName','purchaserName'].includes(key)) delete safe[key];
        }
      }
      return safe;
    });
  }
  return output;
};
