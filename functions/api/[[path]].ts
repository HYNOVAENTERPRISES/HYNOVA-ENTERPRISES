import { HynovaAdvisorEngine } from '../../src/services/advisorEngine';
import { getHynovaPermissions, hasHynovaPermission, shapeWorkspaceCollections, type HynovaPermission } from '../shared/permissions';
import { dispatchWorkflowStageEvent } from '../shared/workflowSync';
import { calculateDepositAmountKes, canAdvanceDeliveryStage, canCompleteDeliveryProject, canAcceptQuoteWorkflow, warrantyEndDate } from '../shared/commercialLifecycle';
import { enqueueNotionTaskSync, processNotionTaskSyncQueue, importNotionTaskUpdates, linkPortalUserToNotion } from '../shared/notionTaskSync';
import { isMatchingPaystackTransaction, isSuccessfulPaystackTransaction, isTerminalUnpaidPaystackTransaction, toPaystackSubunits, verifyPaystackLegacyWebhookSignature, verifyPaystackWebhookSignature } from '../shared/paystack';

interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: { changes: number };
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

interface D1Database {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result[]>;
}

interface Env {
  DB: D1Database;
  FIREBASE_PROJECT_ID: string;
  PLATFORM_ADMIN_UIDS?: string;
  PLATFORM_ORGANIZATION_ID?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  PAYSTACK_SECRET_KEY?: string;
  PAYSTACK_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  NOTION_API_TOKEN?: string;
}

interface UserRow {
  user_id: string;
  firebase_uid: string | null;
  phone: string | null;
  email: string | null;
  display_name: string | null;
}
const missingRuntimeConfiguration = (env: Env): string[] => {
  const missing: string[] = [];
  if (!env.DB) missing.push('DB (Cloudflare D1 binding)');
  if (!env.FIREBASE_PROJECT_ID?.trim()) missing.push('FIREBASE_PROJECT_ID');
  if (!env.PLATFORM_ADMIN_UIDS?.split(',').some((uid) => uid.trim())) missing.push('PLATFORM_ADMIN_UIDS');
  if (!env.PLATFORM_ORGANIZATION_ID?.trim()) missing.push('PLATFORM_ORGANIZATION_ID');

  return missing;
};


interface AuthContext {
  user: UserRow;
  tenantId: string | null;
  role: string | null;
  platformAdmin: boolean;
}

interface FirebaseClaims {
  sub: string;
  aud: string;
  iss: string;
  exp: number;
  iat: number;
  auth_time: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
let cachedJwks: JsonWebKey[] | null = null;
let jwksExpiresAt = 0;

const json = (body: unknown, status = 200, headers?: HeadersInit): Response => {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  responseHeaders.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
};

const base64UrlDecode = (value: string): ArrayBuffer => {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const decoded = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const output = new ArrayBuffer(decoded.byteLength);
  new Uint8Array(output).set(decoded);
  return output;
};

const base64UrlEncode = (value: Uint8Array): string => {
  let binary = '';
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const randomHex = (bytes = 24): string => {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const sha256 = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const timingSafeEqual = (left: string, right: string): boolean => {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
};

const parseBody = async (request: Request): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body)
      ? body as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
};

const getBearerToken = (request: Request): string | null => {
  const header = request.headers.get('Authorization');
  return header?.startsWith('Bearer ') ? header.slice(7).trim() || null : null;
};

const getCookieToken = (request: Request): string | null => {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(/(?:^|;\s*)hynova_session=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
};

const getPlatformAdminUids = (env: Env): Set<string> =>
  new Set((env.PLATFORM_ADMIN_UIDS || '').split(',').map((uid) => uid.trim()).filter(Boolean));

const fetchFirebaseJwks = async (): Promise<JsonWebKey[]> => {
  if (cachedJwks && Date.now() < jwksExpiresAt) return cachedJwks;

  const response = await fetch(FIREBASE_JWKS_URL);
  if (!response.ok) throw new Error(`Firebase key service returned HTTP ${response.status}`);
  const data = await response.json() as { keys?: JsonWebKey[] };
  if (!Array.isArray(data.keys)) throw new Error('Firebase key service returned an invalid response');

  const maxAge = Number(response.headers.get('Cache-Control')?.match(/max-age=(\d+)/)?.[1] || 3600);
  cachedJwks = data.keys;
  jwksExpiresAt = Date.now() + Math.min(maxAge, 3600) * 1000;
  return cachedJwks;
};

const verifyFirebaseIdToken = async (token: string, env: Env): Promise<FirebaseClaims> => {
  if (!env.FIREBASE_PROJECT_ID) throw new Error('FIREBASE_PROJECT_ID is not configured');

  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed Firebase ID token');

  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { alg?: string; kid?: string };
  const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as FirebaseClaims;
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unsupported Firebase ID token signing algorithm');

  const jwk = (await fetchFirebaseJwks()).find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid);
  if (!jwk) throw new Error('Firebase ID token signing key was not found');
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const validSignature = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    base64UrlDecode(parts[2]),
    signedData
  );
  const now = Math.floor(Date.now() / 1000);
  if (!validSignature
    || claims.aud !== env.FIREBASE_PROJECT_ID
    || claims.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`
    || !claims.sub
    || claims.sub.length > 128
    || !Number.isInteger(claims.exp)
    || claims.exp <= now
    || !Number.isInteger(claims.iat)
    || claims.iat > now + 300
    || !Number.isInteger(claims.auth_time)
    || claims.auth_time > now + 300) {
    throw new Error('Firebase ID token is invalid or expired');
  }
  return claims;
};

const getFirebaseClaims = async (request: Request, env: Env): Promise<FirebaseClaims | null> => {
  const token = getBearerToken(request);
  if (!token || token.split('.').length !== 3) return null;
  try {
    return await verifyFirebaseIdToken(token, env);
  } catch {
    return null;
  }
};

const getSessionAuth = async (request: Request, env: Env): Promise<AuthContext | null> => {
  const claims = await getFirebaseClaims(request, env);
  const token = request.headers.get('x-session-token') || getCookieToken(request);
  if (!claims || !token || token.split('.').length === 3) return null;

  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(`
    SELECT u.user_id, u.firebase_uid, u.phone, u.email, u.display_name,
           s.tenant_id, tm.role, s.expires_at
    FROM sessions s
    JOIN users u ON u.user_id = s.user_id
    LEFT JOIN tenant_memberships tm
      ON tm.tenant_id = s.tenant_id AND tm.user_id = s.user_id AND tm.status = 'active'
    WHERE s.token_hash = ? AND u.firebase_uid = ?
      AND (s.tenant_id IS NULL OR EXISTS (
        SELECT 1 FROM tenants t WHERE t.tenant_id = s.tenant_id AND t.status = 'active'
      ))
  `).bind(tokenHash, claims.sub).first<UserRow & { tenant_id: string | null; role: string | null; expires_at: number }>();
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }

  const platformAdmin = Boolean(row.firebase_uid && getPlatformAdminUids(env).has(row.firebase_uid));
  if (!platformAdmin && !row.role) return null;
  return { user: row, tenantId: row.tenant_id, role: row.role || (platformAdmin ? 'ADMIN' : null), platformAdmin };
};

const createSession = async (
  env: Env,
  userId: string,
  tenantId: string | null
): Promise<{ sessionToken: string; expiresAt: number }> => {
  const sessionToken = randomHex(32);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await env.DB.prepare(`
    INSERT INTO sessions (session_id, token_hash, user_id, tenant_id, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).bind(`ses_${randomHex(16)}`, await sha256(sessionToken), userId, tenantId, expiresAt, new Date().toISOString()).run();
  return { sessionToken, expiresAt };
};

const getMemberships = async (env: Env, userId: string) =>
  (await env.DB.prepare(`
    SELECT t.tenant_id, t.name, t.tenant_type, tm.role
    FROM tenant_memberships tm
    JOIN tenants t ON t.tenant_id = tm.tenant_id
    WHERE tm.user_id = ? AND tm.status = 'active' AND t.status = 'active'
    ORDER BY t.tenant_type, t.name
  `).bind(userId).all()).results as Array<{ tenant_id: string; name: string; tenant_type: string; role: string }>;

const requireAuth = async (request: Request, env: Env): Promise<AuthContext | Response> => {
  const auth = await getSessionAuth(request, env);
  return auth || json({ success: false, error: 'Authentication required.' }, 401);
};

const isResponse = (value: AuthContext | Response): value is Response => value instanceof Response;

const requirePermission = (auth: AuthContext, permission: HynovaPermission): Response | null =>
  hasHynovaPermission(getEffectiveWorkspaceRole(auth), permission)
    ? null
    : json({ success: false, error: 'Your role does not have permission to perform this action.', requiredPermission: permission }, 403);

const isFounderIdentity = (auth: AuthContext): boolean =>
  auth.user.firebase_uid === 'CIMcvAZs3sW5xxg1Lbz361rwFfz2'
  && auth.role === 'OWNER'
  && auth.tenantId === 'hynova-platform';

const getEffectiveWorkspaceRole = (auth: AuthContext): string => isFounderIdentity(auth) ? 'FOUNDER' : (auth.role || '');


const getOriginHeaders = (request: Request): Headers => {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  if (origin) {
    const allowed = ['https://hynovaenterprises.com','https://www.hynovaenterprises.com','https://operations.hynovaenterprises.com'].includes(origin.toLowerCase())
      || /^https:\/\/([a-z0-9-]+\.)*hynova-enterprises\.pages\.dev$/i.test(origin)
      || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    if (allowed) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Credentials', 'true');
      headers.set('Vary', 'Origin');
    }
  }
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Session-Token');
  headers.set('X-Content-Type-Options', 'nosniff');
  return headers;
};

const findUserByFirebaseUid = async (env: Env, claims: FirebaseClaims): Promise<UserRow> => {
  const current = await env.DB.prepare('SELECT * FROM users WHERE firebase_uid = ?').bind(claims.sub).first<UserRow>();
  if (current) {
    await env.DB.prepare(`
      UPDATE users SET email = ?, display_name = ? WHERE user_id = ?
    `).bind(claims.email || null, claims.name || null, current.user_id).run();
    return { ...current, email: claims.email || null, display_name: claims.name || null };
  }
  const userId = `usr_${randomHex(16)}`;
  await env.DB.prepare(`
    INSERT INTO users (user_id, firebase_uid, email, display_name, created_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(firebase_uid) DO NOTHING
  `).bind(userId, claims.sub, claims.email || null, claims.name || null, new Date().toISOString()).run();
  const user = await env.DB.prepare('SELECT * FROM users WHERE firebase_uid = ?').bind(claims.sub).first<UserRow>();
  if (!user) throw new Error('Could not create or load Firebase identity');
  return user;
};

const createRecordId = (prefix: string): string => `${prefix}-${randomHex(8).toUpperCase()}`;

const saveTenantRecord = async (
  env: Env,
  tenantId: string,
  organizationId: string | null,
  collection: string,
  recordId: string,
  data: unknown
): Promise<void> => {
  const now = new Date().toISOString();
  const result = await env.DB.prepare(`
    INSERT INTO tenant_records
      (tenant_id, organization_id, collection, record_id, data_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tenant_id, collection, record_id) DO NOTHING
  `).bind(tenantId, organizationId, collection, recordId, JSON.stringify(data), now, now).run();
  if (!result.meta.changes) throw new Error('Record ID already exists.');
};

const readTenantRecords = async (
  env: Env,
  tenantId: string,
  organizationId: string | null,
  collection: string
): Promise<unknown[]> => {
  const result = await env.DB.prepare(`
    SELECT data_json FROM tenant_records
    WHERE collection = ? AND (tenant_id = ? OR (? IS NOT NULL AND organization_id = ?))
    ORDER BY created_at DESC
  `).bind(collection, tenantId, organizationId, organizationId).all<{ data_json: string }>();
  return result.results.map((row) => JSON.parse(row.data_json) as unknown);
};

const getPlatformOrganization = async (env: Env): Promise<string | null> => {
  const organizationId = env.PLATFORM_ORGANIZATION_ID?.trim();
  if (!organizationId) return null;
  const row = await env.DB.prepare(`
    SELECT tenant_id FROM tenants
    WHERE tenant_id = ? AND tenant_type = 'organization' AND status = 'active'
  `).bind(organizationId).first<{ tenant_id: string }>();
  return row?.tenant_id || null;
};

const recordVerifiedPaystackSuccess = async (
  env: Env,
  reference: string,
  invoiceId: string,
  transactionId: unknown
): Promise<void> => {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE payment_attempts SET status = 'success', provider_transaction_id = ?, updated_at = ? WHERE reference = ? AND status = 'pending'")
      .bind(transactionId == null ? null : String(transactionId), now, reference),
    env.DB.prepare(`UPDATE invoices SET status = 'paid'
      WHERE invoice_id = ?
        AND (SELECT COALESCE(SUM(amount_kes), 0) FROM payment_attempts WHERE invoice_id = ? AND status = 'success') >= amount_kes`)
      .bind(invoiceId, invoiceId)
  ]);

  const invoice = await env.DB.prepare(`
    SELECT i.quote_ref,i.deposit_amount_kes,i.amount_kes,o.order_id,o.organization_id,
      q.purchaser_name,q.user_id AS customer_user_id,u.email AS customer_email,w.workflow_id
    FROM invoices i JOIN orders o ON o.quote_ref=i.quote_ref
    JOIN quotes q ON q.quote_ref=i.quote_ref JOIN users u ON u.user_id=q.user_id
    LEFT JOIN project_workflows w ON w.quote_ref=i.quote_ref AND w.organization_id=o.organization_id
    WHERE i.invoice_id=?
  `).bind(invoiceId).first<{quote_ref:string;deposit_amount_kes:number;amount_kes:number;order_id:string;organization_id:string|null;purchaser_name:string;customer_user_id:string;customer_email:string|null;workflow_id:string|null}>();
  if (!invoice) return;
  const paid = await env.DB.prepare("SELECT COALESCE(SUM(amount_kes),0) AS total FROM payment_attempts WHERE invoice_id=? AND status='success'")
    .bind(invoiceId).first<{total:number}>();
  if (Number(paid?.total||0) < Number(invoice.deposit_amount_kes||0)) return;

  const organizationId = invoice.organization_id || 'hynova-platform';
  const job = await env.DB.prepare("SELECT job_id,status FROM jobs WHERE order_id=? AND (organization_id=? OR tenant_id=?)")
    .bind(invoice.order_id,organizationId,organizationId).first<{job_id:string;status:string}>();
  if (!job) return;
  if(invoice.workflow_id&&['Queued for Dispatch','Awaiting deposit'].includes(job.status))await env.DB.batch([
    env.DB.prepare("UPDATE project_workflows SET status='IN_PROGRESS',updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('CUSTOMER_ACCEPTED','IN_PROGRESS')").bind(now,invoice.workflow_id,organizationId),
    env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?, 'DEPOSIT_CONFIRMED',?,?,?)").bind(createRecordId('HYN-WFE'),invoice.workflow_id,invoice.customer_user_id,JSON.stringify({invoiceId,quoteRef:invoice.quote_ref,verifiedDepositKes:Number(paid?.total||0)}),now)
  ]);
  const lifecycleWrites=await env.DB.batch([
    env.DB.prepare("UPDATE orders SET payment_status=CASE WHEN ? >= ? THEN 'Paid' ELSE 'Deposit Paid' END,escrow_status='Funded',deposit_confirmed_at=COALESCE(deposit_confirmed_at,?) WHERE order_id=? AND organization_id=?")
      .bind(Number(paid?.total||0),Number(invoice.amount_kes||0),now,invoice.order_id,organizationId),
    env.DB.prepare("UPDATE jobs SET status='Procurement' WHERE job_id=? AND organization_id=? AND status IN ('Queued for Dispatch','Awaiting deposit')")
      .bind(job.job_id,organizationId),
    env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'DEPOSIT_CONFIRMED',?,?,?)")
      .bind('HYN-LCE-'+crypto.randomUUID(),organizationId,job.job_id,invoiceId,JSON.stringify({invoiceId,quoteRef:invoice.quote_ref,depositPaidKes:Number(paid?.total||0),depositRequiredKes:invoice.deposit_amount_kes}),now),
    env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'PROCUREMENT_STARTED',?,?,?)")
      .bind('HYN-LCE-'+crypto.randomUUID(),organizationId,job.job_id,invoiceId,JSON.stringify({invoiceId,quoteRef:invoice.quote_ref}),now)
  ]);
  if (Number(lifecycleWrites[1]?.meta?.changes||0)>0) {
    const previousStage=job.status==='Queued for Dispatch'?'Awaiting deposit':job.status;
    const eventId=createRecordId('HYN-EVT');
    const portalUrl='https://hynovaenterprises.com/';
    const eventPayload={title:invoice.purchaser_name||('HYNOVA project '+job.job_id),portalUrl,externalRecipientEmail:invoice.customer_email,externalRecipientName:invoice.purchaser_name,externalAudience:'customer'};
    await env.DB.batch([
      env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,'job',?,?,?,?,?)")
        .bind(createRecordId('HYN-STG'),organizationId,organizationId,job.job_id,previousStage,'Procurement',invoice.customer_user_id,now),
      env.DB.prepare("INSERT INTO workflow_event_outbox (event_id,tenant_id,organization_id,entity_type,entity_id,previous_stage,new_stage,actor_user_id,event_payload_json,created_at) VALUES (?,?,?,'job',?,?,'Procurement',?,?,?)")
        .bind(eventId,organizationId,organizationId,job.job_id,previousStage,invoice.customer_user_id,JSON.stringify(eventPayload),now)
    ]);
    await dispatchWorkflowStageEvent(env,{
      eventId,tenantId:organizationId,organizationId,entityType:'job',entityId:job.job_id,
      previousStage,newStage:'Procurement',actorUserId:invoice.customer_user_id,portalUrl,
      title:String(eventPayload.title),createdAt:now,
      externalRecipientEmail:invoice.customer_email,externalRecipientName:invoice.purchaser_name,externalAudience:'customer'
    });
  }
};

const shapeQuoteForRole = (role: string | null, quote: Record<string, unknown>): Record<string, unknown> => {
  if (role === 'OWNER' || role === 'FINANCE') return quote;
  const safe = { ...quote };
  for (const key of ['hardware_subtotal_kes','labour_kes','vat_kes','raw_json','direct_cost_kes','upfront_cost_kes','contribution_kes','contribution_margin_bps','markup_bps','bom_json']) delete safe[key];
  return safe;
};

const handleRequest = async (request: Request, env: Env): Promise<Response> => {
  const sanitizedHeaders = new Headers(request.headers);
  for (const header of sanitizedHeaders.keys()) {
    if (/^x-(user-|role$|admin$|hynova-role$|verified-google-email$|google-token$|forwarded-)/i.test(header)) {
      sanitizedHeaders.delete(header);
    }
  }
  request = new Request(request, { headers: sanitizedHeaders });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!env.DB) return json({ success: false, error: 'Cloudflare D1 binding DB is not configured.' }, 503);

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method === 'POST' && path === '/api/payments/webhook') {
    const apiSecret = env.PAYSTACK_SECRET_KEY || '';
    const webhookSecret = env.PAYSTACK_WEBHOOK_SECRET || '';
    if (!apiSecret.startsWith('sk_test_') || (webhookSecret && !webhookSecret.startsWith('whsec_'))) {
      return json({ success: false, error: 'Paystack test-mode webhook configuration is not complete.' }, 503);
    }
    const rawBody = await request.arrayBuffer();
    const validSignature = webhookSecret
      ? await verifyPaystackWebhookSignature(rawBody, request.headers.get('Paystack-Signature'), webhookSecret)
      : await verifyPaystackLegacyWebhookSignature(rawBody, request.headers.get('X-Paystack-Signature'), apiSecret);
    if (!validSignature) {
      return json({ success: false, error: 'Invalid Paystack webhook signature.' }, 401);
    }
    let event: { event?: unknown; data?: { reference?: unknown } };
    try {
      event = JSON.parse(new TextDecoder().decode(rawBody)) as { event?: unknown; data?: { reference?: unknown } };
    } catch {
      return json({ success: false, error: 'Invalid webhook JSON.' }, 400);
    }
    if (event.event !== 'charge.success' || typeof event.data?.reference !== 'string') return json({ success: true, received: true });
    const reference = event.data.reference;
    const payment = await env.DB.prepare(
      "SELECT reference, amount_kes FROM payment_attempts WHERE reference = ? AND status = 'pending'"
    ).bind(reference).first<{ reference: string; amount_kes: number }>();
    if (!payment) return json({ success: true, received: true });
    const verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` }
    });
    const verified = await verifyResponse.json() as { status?: boolean; data?: { status?: unknown; reference?: unknown; currency?: unknown; amount?: unknown; id?: unknown } };
    if (!verifyResponse.ok || verified.status !== true || !verified.data
      || !isSuccessfulPaystackTransaction(verified.data, { reference, amountKes: payment.amount_kes })) {
      return json({ success: false, error: 'Paystack transaction could not be verified.' }, 502);
    }
    const paymentInvoice = await env.DB.prepare('SELECT invoice_id FROM payment_attempts WHERE reference = ?')
      .bind(reference).first<{ invoice_id: string }>();
    if (!paymentInvoice) return json({ success: true, received: true });
    await recordVerifiedPaystackSuccess(env, reference, paymentInvoice.invoice_id, verified.data.id);
    return json({ success: true, received: true });
  }

  const body = method === 'POST' || method === 'PATCH' || method === 'DELETE' ? await parseBody(request) : {};

  if (method === 'GET' && path === '/api/health') {
    return json({ success: true, service: 'HYNOVA Cloudflare API', timestamp: new Date().toISOString() });
  }

  if (method === 'POST' && (path === '/api/auth/google/session' || path === '/api/auth/session')) {
    const token = getBearerToken(request);
    if (!token) return json({ success: false, error: 'Firebase ID token is required.' }, 401);
    let claims: FirebaseClaims;
    try {
      claims = await verifyFirebaseIdToken(token, env);
    } catch {
      return json({ success: false, error: 'Firebase sign-in could not be verified.' }, 401);
    }
    if (!claims.email || claims.email_verified !== true) return json({ success: false, error: 'A verified email address is required.' }, 403);

    const user = await findUserByFirebaseUid(env, claims);
    const memberships = await getMemberships(env, user.user_id);
    const platformAdmin = getPlatformAdminUids(env).has(claims.sub);
    if (!memberships.length && !platformAdmin) {
      return json({ success: false, error: 'This account has no organization access. Ask an organization administrator for an invitation.' }, 403);
    }

    const requestedTenant = typeof body.tenantId === 'string' ? body.tenantId : null;
    if (memberships.length > 1 && !requestedTenant) {
      return json({ success: false, code: 'TENANT_SELECTION_REQUIRED', memberships, platformAdmin }, 409);
    }
    const selected = requestedTenant
      ? memberships.find((membership) => membership.tenant_id === requestedTenant)
      : memberships[0];
    if (requestedTenant && !selected) return json({ success: false, error: 'You are not a member of that organization.' }, 403);
    const session = await createSession(env, user.user_id, selected?.tenant_id || null);
    return json({
      success: true,
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
      user: { userId: user.user_id, email: user.email, displayName: user.display_name },
      tenant: selected || null,
      memberships,
      platformAdmin
    });
  }

  if (method === 'GET' && path === '/api/staff/permissions') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !auth.role) return json({ success: false, error: 'An active organization membership is required.' }, 403);
    const founder = isFounderIdentity(auth);
    const permissions = founder
      ? ['workspace.view','dashboard.company','enquiries.view','projects.view']
      : getHynovaPermissions(auth.role);
    return json({ success: true, role: founder ? 'FOUNDER' : auth.role, permissions, tenantId: auth.tenantId });
  }

  if (method === 'GET' && path === '/api/auth/me') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    return json({
      success: true,
      authenticated: true,
      userId: auth.user.user_id,
      email: auth.user.email,
      phone: auth.user.phone,
      tenantId: auth.tenantId,
      role: auth.role,
      platformAdmin: auth.platformAdmin,
      memberships: await getMemberships(env, auth.user.user_id)
    });
  }

  if (method === 'GET' && path === '/api/founder/overview') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    // Founder reporting is intentionally restricted to Josh's verified Firebase identity.
    // OWNER membership alone does not grant access to this executive overview.
    if (auth.user.firebase_uid !== 'CIMcvAZs3sW5xxg1Lbz361rwFfz2'
      || auth.role !== 'OWNER' || auth.tenantId !== 'hynova-platform') {
      return json({ success: false, error: 'Founder dashboard access is restricted.' }, 403);
    }

    const tenantId = auth.tenantId;
    const [
      enquiries, quoteSummary, jobSummary, orderSummary, invoiceSummary,
      payments, applications, staff, recentEnquiries, recentQuotes, recentJobs, recentApplications
    ] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN follow_up_status = 'New' THEN 1 ELSE 0 END) AS new_count,
        SUM(CASE WHEN follow_up_status IN ('Survey Requested','Survey Booked','Survey Completed','Quote Prepared') THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN follow_up_status = 'Converted' THEN 1 ELSE 0 END) AS converted
        FROM lead_enquiries WHERE organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform')`).bind(tenantId, tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status IN ('Active Quote','Accepted') THEN 1 ELSE 0 END) AS active,
        COALESCE(SUM(CASE WHEN status IN ('Active Quote','Accepted') THEN grand_total_kes ELSE 0 END),0) AS pipeline_kes
        FROM quotes WHERE tenant_id = ? OR organization_id = ?`).bind(tenantId, tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status NOT IN ('Completed','Cancelled','Closed') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status IN ('Queued for Dispatch','Awaiting Technician Assignment') THEN 1 ELSE 0 END) AS awaiting_dispatch
        FROM jobs WHERE tenant_id = ? OR organization_id = ?`).bind(tenantId, tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN payment_status IN ('Paid','Complete','Completed') THEN 1 ELSE 0 END) AS paid,
        SUM(CASE WHEN escrow_status IN ('Funded','Locked','Locked in M-Pesa Escrow') THEN 1 ELSE 0 END) AS escrow_funded
        FROM orders WHERE tenant_id = ? OR organization_id = ?`).bind(tenantId, tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'issued' THEN 1 ELSE 0 END) AS issued,
        SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid,
        COALESCE(SUM(CASE WHEN status = 'issued' THEN amount_kes ELSE 0 END),0) AS issued_kes
        FROM invoices WHERE tenant_id = ? OR organization_id = ?`).bind(tenantId, tenantId).first(),
      env.DB.prepare(`SELECT COALESCE(SUM(CASE WHEN status = 'success' THEN amount_kes ELSE 0 END),0) AS received_kes,
        COALESCE(SUM(CASE WHEN status = 'success' AND substr(created_at,1,7) = strftime('%Y-%m','now') THEN amount_kes ELSE 0 END),0) AS received_this_month_kes,
        COUNT(CASE WHEN status = 'success' THEN 1 END) AS successful_transactions
        FROM payment_attempts WHERE tenant_id = ?`).bind(tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'PENDING REVIEW' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'UNDER VERIFICATION' THEN 1 ELSE 0 END) AS under_verification,
        SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) AS approved
        FROM technician_applications`).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
        FROM tenant_memberships WHERE tenant_id = ?`).bind(tenantId).first(),
      env.DB.prepare(`SELECT follow_up_status AS status, created_at FROM lead_enquiries
        WHERE organization_id = ? OR organization_id IS NULL ORDER BY created_at DESC LIMIT 4`).bind(tenantId).all(),
      env.DB.prepare(`SELECT status, created_at FROM quotes
        WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC LIMIT 4`).bind(tenantId, tenantId).all(),
      env.DB.prepare(`SELECT status, created_at FROM jobs
        WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC LIMIT 4`).bind(tenantId, tenantId).all(),
      env.DB.prepare(`SELECT status, created_at FROM technician_applications
        ORDER BY created_at DESC LIMIT 4`).all()
    ]);

    const updates = [
      ...(recentEnquiries.results || []).map((r: any) => ({ area: 'Customer enquiries', status: r.status, at: r.created_at })),
      ...(recentQuotes.results || []).map((r: any) => ({ area: 'Quotations', status: r.status, at: r.created_at })),
      ...(recentJobs.results || []).map((r: any) => ({ area: 'Project delivery', status: r.status, at: r.created_at })),
      ...(recentApplications.results || []).map((r: any) => ({ area: 'Technician network', status: r.status, at: r.created_at }))
    ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 10);

    return json({
      success: true,
      asOf: new Date().toISOString(),
      business: {
        enquiries: enquiries || {},
        quotations: quoteSummary || {},
        projects: jobSummary || {},
        orders: orderSummary || {},
        invoices: invoiceSummary || {},
        payments: payments || {},
        technicianNetwork: applications || {},
        team: staff || {}
      },
      recentUpdates: updates,
      dataNotes: {
        cashReceived: 'Confirmed successful payment transactions only.',
        quotationPipeline: 'Active and accepted quotation value; not recognised revenue.',
        operationalCoverage: 'Counts reflect records currently held in the HYNOVA production database.'
      }
    });
  }

  if (method === 'POST' && path === '/api/auth/tenant/select') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const tenantId = typeof body.tenantId === 'string' ? body.tenantId : '';
    const membership = await env.DB.prepare(`
      SELECT tm.role FROM tenant_memberships tm
      JOIN tenants t ON t.tenant_id = tm.tenant_id
      WHERE tm.user_id = ? AND tm.tenant_id = ? AND tm.status = 'active' AND t.status = 'active'
    `).bind(auth.user.user_id, tenantId).first<{ role: string }>();
    if (!membership) return json({ success: false, error: 'You are not an active member of that organization.' }, 403);
    const previousToken = request.headers.get('x-session-token') || getCookieToken(request);
    if (previousToken) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(previousToken)).run();
    const session = await createSession(env, auth.user.user_id, tenantId);
    return json({ success: true, sessionToken: session.sessionToken, expiresAt: session.expiresAt, tenantId, role: membership.role });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const tokens = new Set<string>();
    for (const token of [request.headers.get('x-session-token'), getCookieToken(request)]) {
      if (token && token.split('.').length !== 3) tokens.add(token);
    }
    for (const token of tokens) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    }
    return json({ success: true, message: 'Logged out successfully.' }, 200, {
      'Set-Cookie': 'hynova_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'
    });
  }

  if (method === 'POST' && path === '/api/admin/organizations') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.platformAdmin) return json({ success: false, error: 'Platform administrator access required.' }, 403);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 160) return json({ success: false, error: 'Organization name is required and must be under 160 characters.' }, 400);
    const tenantId = `org_${randomHex(16)}`;
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO tenants (tenant_id, tenant_type, name, created_at) VALUES (?, 'organization', ?, ?)").bind(tenantId, name, now),
      env.DB.prepare("INSERT INTO tenant_memberships (tenant_id, user_id, role, created_at) VALUES (?, ?, 'OWNER', ?)").bind(tenantId, auth.user.user_id, now)
    ]);
    const session = await createSession(env, auth.user.user_id, tenantId);
    return json({ success: true, organization: { tenantId, name, role: 'OWNER' }, sessionToken: session.sessionToken });
  }

  const inviteMatch = path.match(/^\/api\/organizations\/([^/]+)\/invites$/);
  if (method === 'POST' && inviteMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const tenantId = decodeURIComponent(inviteMatch[1]);
    const membership = await env.DB.prepare(`
      SELECT role FROM tenant_memberships
      WHERE tenant_id = ? AND user_id = ? AND status = 'active'
    `).bind(tenantId, auth.user.user_id).first<{ role: string }>();
    if (isFounderIdentity(auth) || !membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
      return json({ success: false, error: 'Organization owner or administrator access required.' }, 403);
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = typeof body.role === 'string' ? body.role.toUpperCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !['ADMIN', 'SALES', 'TECHNICIAN', 'SUPPLIER', 'PARTNER', 'DISPATCH', 'OPERATIONS', 'FINANCE', 'EXECUTIVE'].includes(role)
      || (membership.role === 'ADMIN' && role === 'ADMIN')) {
      return json({ success: false, error: 'Provide a valid email and an allowed organization role.' }, 400);
    }
    const inviteToken = randomHex(32);
    const inviteId = `inv_${randomHex(16)}`;
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
      return json({ success: false, error: 'Invitation email is not configured yet. Ask the Cloudflare administrator to configure RESEND_API_KEY and RESEND_FROM_EMAIL for this environment.' }, 503);
    }
    const inviteUrl = new URL(request.url);
    inviteUrl.pathname = '/';
    inviteUrl.search = new URLSearchParams({ portal: 'staff', invite: inviteToken, email }).toString();
    const expiresLabel = new Date(expiresAt).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' });
    const emailHtml = `
      <div style="margin:0;padding:32px 16px;background:#f7f7f7;font-family:Arial,sans-serif;color:#2d2d2d">
        <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e5e5;border-radius:16px;overflow:hidden">
          <div style="background:#2d2d2d;padding:24px 28px;color:#ffffff"><div style="font-size:12px;letter-spacing:2px;color:#e6a4a7;font-weight:bold">HYNOVA ENTERPRISES</div><h1 style="margin:10px 0 0;font-size:24px">Staff invitation</h1></div>
          <div style="padding:28px">
            <p style="font-size:16px;line-height:1.6">You have been invited to join the HYNOVA staff workspace.</p>
            <p style="font-size:14px;line-height:1.7"><strong>Work email:</strong> ${email}<br/><strong>Assigned role:</strong> ${role}</p>
            <p style="margin:28px 0"><a href="${inviteUrl.toString()}" style="display:inline-block;background:#bb0d15;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:8px;font-weight:bold">Accept invitation</a></p>
            <p style="font-size:13px;color:#666;line-height:1.6">This invitation expires on ${expiresLabel} (East Africa Time) and can only be used with the invited email address. If you were not expecting this invitation, you can ignore this email.</p>
            <p style="font-size:12px;color:#888;word-break:break-all">If the button does not work, copy this link:<br/>${inviteUrl.toString()}</p>
          </div>
          <div style="padding:16px 28px;background:#f7f7f7;font-size:12px;color:#777">HYNOVA ENTERPRISES · LIMITLESS ACCESS</div>
        </div>
      </div>`;
    const emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [email], subject: 'Your HYNOVA staff invitation', html: emailHtml })
    });
    if (!emailResponse.ok) {
      const detail = await emailResponse.text();
      return json({ success: false, error: 'Invitation email could not be sent. The invitation was not activated. Email provider response: ' + detail.slice(0, 300) }, 502);
    }
    const emailResult = await emailResponse.json() as { id?: string };
    await env.DB.prepare(`
      INSERT INTO organization_invites
        (invite_id, tenant_id, email, role, token_hash, invited_by, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(inviteId, tenantId, email, role, await sha256(inviteToken), auth.user.user_id, expiresAt, new Date().toISOString()).run();
    return json({ success: true, inviteId, expiresAt, emailSent: true, emailId: emailResult.id || null });
  }

  if (method === 'POST' && path === '/api/organization-invites/accept') {
    const token = getBearerToken(request);
    if (!token) return json({ success: false, error: 'Firebase ID token is required.' }, 401);
    let claims: FirebaseClaims;
    try {
      claims = await verifyFirebaseIdToken(token, env);
    } catch {
      return json({ success: false, error: 'Google sign-in could not be verified.' }, 401);
    }
    if (!claims.email || claims.email_verified !== true) return json({ success: false, error: 'A verified Google email is required.' }, 403);
    const inviteToken = typeof body.inviteToken === 'string' ? body.inviteToken : '';
    if (!inviteToken) return json({ success: false, error: 'Invitation token is required.' }, 400);
    const invite = await env.DB.prepare(`
      SELECT invite_id, tenant_id, email, role, expires_at, accepted_at
      FROM organization_invites WHERE token_hash = ?
    `).bind(await sha256(inviteToken)).first<{
      invite_id: string; tenant_id: string; email: string; role: string; expires_at: number; accepted_at: string | null;
    }>();
    if (!invite || invite.accepted_at || invite.expires_at <= Date.now() || invite.email !== claims.email.toLowerCase()) {
      return json({ success: false, error: 'Invitation is invalid, expired, already used, or belongs to another email.' }, 403);
    }
    const user = await findUserByFirebaseUid(env, claims);
    const claimedAt = `${new Date().toISOString()}:${randomHex(8)}`;
    // Claim by the secret token hash, not the caller-visible invite ID. D1 batch
    // executes atomically: only the request that changes one row can create membership.
    const results = await env.DB.batch([
      env.DB.prepare(`
        UPDATE organization_invites
           SET accepted_at = ?
         WHERE token_hash = ?
           AND accepted_at IS NULL
           AND expires_at > ?
           AND lower(email) = ?
      `).bind(claimedAt, await sha256(inviteToken), Date.now(), claims.email.toLowerCase()),
      env.DB.prepare(`
        INSERT OR IGNORE INTO tenant_memberships (tenant_id, user_id, role, created_at)
        SELECT tenant_id, ?, role, ?
          FROM organization_invites
         WHERE token_hash = ?
           AND accepted_at = ?
           AND lower(email) = ?
      `).bind(user.user_id, claimedAt, await sha256(inviteToken), claimedAt, claims.email.toLowerCase())
    ]);
    if (results[0]?.meta?.changes !== 1) {
      return json({ success: false, error: 'Invitation is invalid, expired, or already used.' }, 403);
    }
    return json({ success: true, tenantId: invite.tenant_id, role: invite.role });
  }

  if (method === 'POST' && path === '/api/recommend') {
    const budget = Number(body.budget);
    if (!Number.isFinite(budget) || budget < 5000) {
      return json({
        success: false,
        error: 'The minimum permitted AI project budget is KES 5,000.',
        minBudgetKES: 5000
      }, 400);
    }
    const location = typeof body.location === 'string' ? body.location : 'Nairobi County';
    const propertyType = typeof body.propertyType === 'string' ? body.propertyType : 'Residential Villa / Compound';
    const needs = Array.isArray(body.needs)
      ? body.needs.filter((item): item is string => typeof item === 'string')
      : [typeof body.needs === 'string' ? body.needs : 'Solar & CCTV'];
    const recommendation = HynovaAdvisorEngine.generateThreeTierRecommendation({
      categoryText: needs.join(' '),
      selectedBudgetKES: budget,
      location,
      propertyType,
      goalsText: typeof body.goals === 'string' ? body.goals : ''
    });
    const activeTier = recommendation.hynovaRecommendedTier;
    const hardwareBillOfMaterials = activeTier.items
      .filter((item) => !item.isService)
      .map((item) => ({
        item: item.name,
        specs: item.description,
        quantity: `${item.quantity} ${item.uom}`,
        supplierCategory: item.sku.startsWith('HYN-SOL')
          ? 'Solar Power'
          : item.sku.startsWith('HYN-SEC') || item.sku.startsWith('HYN-CAM')
            ? 'Security Optics'
            : 'Infrastructure'
      }));
    return json({
      success: true,
      data: {
        packageName: `HYNOVA ${recommendation.scopeCategory} — ${activeTier.headline}`,
        executiveSummary: `Catalog-verified ${recommendation.scopeCategory.toLowerCase()} engineered for ${propertyType} in ${location}, within your KES ${budget.toLocaleString()} budget.`,
        affordabilityPromise: budget <= 20000
          ? "Let's start with what you have and build from there. (Tuanze na kile ulicho nacho.)"
          : 'Our recommended option gives you the strongest solution within your selected budget.',
        pricingDisclaimer: recommendation.pricingIntegrityNote,
        estimatedProjectRangeKES: `KES ${recommendation.lowestPriceTier.grandTotalInclVatKES.toLocaleString()} – KES ${activeTier.grandTotalInclVatKES.toLocaleString()}`,
        recommendedTier: 'Recommended',
        lowestPriceTier: recommendation.lowestPriceTier,
        middlePriceTier: recommendation.middlePriceTier,
        hynovaRecommendedTier: activeTier,
        selectedBudgetKES: budget,
        technicianStatus: recommendation.technicianStatus,
        pricingIntegrityNote: recommendation.pricingIntegrityNote,
        phasedRoadmap: {
          achievedToday: activeTier.phasedPath?.achievedToday || [],
          phasedApproach: activeTier.phasedPath?.phasedApproach || [],
          futureUpgrades: activeTier.phasedPath?.futureUpgrades || [],
          costEffectiveSummary: activeTier.phasedPath?.costAdvantage || recommendation.pricingIntegrityNote
        },
        estimatedCosts: {
          hardwareKES: activeTier.hardwareTotalInclVatKES,
          installationKES: activeTier.servicesTotalInclVatKES,
          permitsAndCommissioningKES: 0,
          totalKES: activeTier.grandTotalInclVatKES,
          monthlyFinancingEstimateKES: Math.round(activeTier.grandTotalInclVatKES / 12 * 1.08)
        },
        timeline: activeTier.estimatedTimeline,
        hardwareBillOfMaterials,
        requiredTechnician: {
          specialty: activeTier.headline.includes('Solar') ? 'Solar PV & Inverter Systems' : 'Smart Security & Data Cabling',
          minimumRank: 'Certified Technician',
          certificationsRequired: ['NCA Telecommunications', 'EPRA Solar Compliance'],
          assignedCount: 0
        },
        maintenanceOptions: [],
        financingOptions: [],
        kenyanComplianceNotes: 'Final design and pricing are subject to physical site assessment and engineering validation.'
      }
    });
  }

  if (method === 'POST' && (path === '/api/ai-agent' || path === '/api/ai-agent-query')) {
    const agentType = typeof body.agentType === 'string'
      ? body.agentType
      : typeof body.role === 'string' ? body.role : 'customer';
    const userQuery = typeof body.userQuery === 'string'
      ? body.userQuery
      : typeof body.query === 'string' ? body.query : '';
    if (!userQuery.trim()) return json({ success: false, error: 'A question is required.' }, 400);
    if (!['customer', 'technician', 'supplier', 'admin'].includes(agentType)) {
      return json({ success: false, error: 'Unsupported AI agent role.' }, 400);
    }
    if (agentType !== 'customer') {
      const auth = await requireAuth(request, env);
      if (isResponse(auth)) return auth;
      const allowedRoles: Record<string, string[]> = {
        technician: ['TECHNICIAN', 'DISPATCH', 'OPERATIONS', 'ADMIN', 'EXECUTIVE'],
        supplier: ['SUPPLIER', 'OPERATIONS', 'ADMIN', 'EXECUTIVE'],
        admin: ['OWNER', 'ADMIN', 'EXECUTIVE']
      };
      if (!auth.role || !allowedRoles[agentType].includes(auth.role)) {
        return json({ success: false, error: 'Your organization role is not authorized to use this AI agent.' }, 403);
      }
    }
    if (!env.GEMINI_API_KEY) return json({ success: false, error: 'Gemini service is not configured.' }, 503);

    const systemInstruction = agentType === 'customer'
      ? 'You are HYNOVA Customer AI Advisor. Give practical, safe, Kenya-focused guidance on solar, security, networking, and automation. Keep recommendations within the customer budget and never invent technicians or claim that a booking or payment was completed.'
      : `You are HYNOVA ${agentType} operations assistant. Provide accurate, safety-conscious guidance. Do not claim access to private customer records or perform operational actions.`;
    const apiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL || 'gemini-2.5-flash')}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: userQuery.slice(0, 12000) }] }],
          generationConfig: { maxOutputTokens: 1200, temperature: 0.4 }
        })
      }
    );
    const data = await apiResponse.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!apiResponse.ok) {
      console.error('Gemini request failed:', apiResponse.status, data.error?.message);
      return json({ success: false, error: 'AI service request failed.' }, 502);
    }
    const answer = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim();
    if (!answer) return json({ success: false, error: 'AI service returned an empty response.' }, 502);
    return json({ success: true, text: answer, answer });
  }

  if (path === '/api/staff/workspace/summary' && method === 'GET') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !hasHynovaPermission(getEffectiveWorkspaceRole(auth), 'workspace.view')) {
      return json({ success: false, error: 'Workspace access is required.' }, 403);
    }
    const role = getEffectiveWorkspaceRole(auth);
    const [enquiries, customers, quotes, jobs, invoices, payments] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN follow_up_status = 'New' THEN 1 ELSE 0 END) AS new_count,
        SUM(CASE WHEN follow_up_status IN ('Contacted','Survey Requested','Survey Booked','Survey Completed','Quote Prepared') THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN follow_up_status = 'Converted' THEN 1 ELSE 0 END) AS converted
        FROM lead_enquiries WHERE organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform')`).bind(auth.tenantId, auth.tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total FROM tenant_records
        WHERE collection = 'customers' AND (tenant_id = ? OR organization_id = ?)`).bind(auth.tenantId, auth.tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status IN ('Active Quote','Accepted') THEN 1 ELSE 0 END) AS active
        FROM quotes WHERE tenant_id = ? OR organization_id = ?`).bind(auth.tenantId, auth.tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status NOT IN ('Completed','Cancelled','Closed') THEN 1 ELSE 0 END) AS active
        FROM jobs WHERE tenant_id = ? OR organization_id = ?`).bind(auth.tenantId, auth.tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'issued' THEN 1 ELSE 0 END) AS outstanding,
        SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid
        FROM invoices WHERE tenant_id = ? OR organization_id = ?`).bind(auth.tenantId, auth.tenantId).first(),
      env.DB.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'success' THEN amount_kes ELSE 0 END) AS received_kes
        FROM payment_attempts WHERE tenant_id = ?`).bind(auth.tenantId).first(),
    ]);
    const result: Record<string, unknown> = {};
    if (['OWNER','ADMIN','SALES','OPERATIONS','EXECUTIVE','FOUNDER'].includes(role)) {
      result.enquiries = enquiries;
      result.customers = customers;
      result.quotes = quotes;
      result.jobs = jobs;
    }
    if (['OWNER','ADMIN','FINANCE'].includes(role)) {
      result.invoices = invoices;
      result.payments = payments;
    }
    if (role === 'FOUNDER' || role === 'EXECUTIVE') {
      // Management receives counts only; never individual payment, invoice or customer records.
      delete result.invoices;
      delete result.payments;
    }
    return json({ success: true, role, summary: result, generatedAt: new Date().toISOString() });
  }

  if (path === '/api/staff/enquiries' && method === 'GET') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'enquiries.view')) {
      return json({ success: false, error: 'Your role cannot view enquiry records.' }, 403);
    }
    const status = url.searchParams.get('status');
    const allowedStatuses = ['New','Contacted','Survey Requested','Survey Booked','Survey Completed','Quote Prepared','Converted','Closed'];
    if (status && !allowedStatuses.includes(status)) return json({ success: false, error: 'Invalid enquiry status filter.' }, 400);
    const rows = await env.DB.prepare(`
      SELECT e.lead_ref, e.customer_name, e.customer_phone, e.customer_email,
        e.requested_service, e.customer_request, e.county, e.town, e.source,
        e.follow_up_status, e.created_at, e.updated_at,
        l.customer_id AS converted_customer_id
      FROM lead_enquiries e
      LEFT JOIN lead_enquiry_customer_links l
        ON l.lead_ref = e.lead_ref AND l.organization_id = ?
      WHERE (e.organization_id = ? OR (e.organization_id IS NULL AND ? = 'hynova-platform'))
        AND (? IS NULL OR e.follow_up_status = ?)
      ORDER BY CASE e.follow_up_status WHEN 'New' THEN 0 WHEN 'Contacted' THEN 1 ELSE 2 END,
        e.created_at DESC LIMIT 200
    `).bind(auth.tenantId, auth.tenantId, auth.tenantId, status, status).all();
    const enquiries = rows.results.map((row) => {
      if (role !== 'EXECUTIVE' && role !== 'FOUNDER') return row;
      const { customer_phone: _phone, customer_email: _email, ...restricted } = row;
      return restricted;
    });
    return json({ success: true, count: enquiries.length, enquiries });
  }

  const enquiryMatch = path.match(/^\/api\/staff\/enquiries\/([^/]+)$/);
  if (method === 'PATCH' && enquiryMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'enquiries.manage')) {
      return json({ success: false, error: 'Your role cannot update customer enquiries.' }, 403);
    }
    const leadRef = decodeURIComponent(enquiryMatch[1]);
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    const allowedStatuses = ['New','Contacted','Survey Requested','Survey Booked','Survey Completed','Quote Prepared','Converted','Closed'];
    if (!allowedStatuses.includes(status)) return json({ success: false, error: 'Choose a valid enquiry status.' }, 400);
    const current = await env.DB.prepare(`SELECT follow_up_status FROM lead_enquiries
      WHERE lead_ref = ? AND (organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform'))`).bind(leadRef, auth.tenantId, auth.tenantId)
      .first<{follow_up_status:string;customer_name:string;customer_email:string|null}>();
    if (!current) return json({ success: false, error: 'Enquiry not found.' }, 404);
    if (current.follow_up_status === 'Converted' && status !== 'Converted') {
      return json({ success: false, error: 'A converted enquiry cannot be moved backwards. Update the customer or project record instead.' }, 409);
    }
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`UPDATE lead_enquiries SET follow_up_status = ?, updated_at = ?
        WHERE lead_ref = ? AND (organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform'))`).bind(status, now, leadRef, auth.tenantId, auth.tenantId),
      env.DB.prepare(`INSERT INTO lead_enquiry_activity
        (activity_id, lead_ref, organization_id, actor_user_id, action, previous_status, new_status, note, created_at)
        VALUES (?, ?, ?, ?, 'STATUS_CHANGED', ?, ?, ?, ?)`).bind(createRecordId('HYN-ACT'), leadRef, auth.tenantId, auth.user.user_id,
          current.follow_up_status, status, typeof body.note === 'string' ? body.note.trim().slice(0,1000) : null, now)
    ]);
    return json({ success: true, leadRef, previousStatus: current.follow_up_status, status, updatedAt: now });
  }

  const enquiryDetailMatch = path.match(/^\/api\/staff\/enquiries\/([^/]+)\/detail$/);
  if (method === 'GET' && enquiryDetailMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'enquiries.view')) {
      return json({ success: false, error: 'Your role cannot view enquiry details.' }, 403);
    }
    const leadRef = decodeURIComponent(enquiryDetailMatch[1]);
    const lead = await env.DB.prepare(`SELECT lead_ref, customer_name, customer_phone, customer_email,
      requested_service, customer_request, county, town, source, follow_up_status, created_at, updated_at
      FROM lead_enquiries WHERE lead_ref = ? AND (organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform'))`)
      .bind(leadRef, auth.tenantId, auth.tenantId).first<Record<string, unknown>>();
    if (!lead) return json({ success: false, error: 'Enquiry not found.' }, 404);
    const [activity, link] = await Promise.all([
      env.DB.prepare(`SELECT activity_id, actor_user_id, action, previous_status, new_status, note, created_at
        FROM lead_enquiry_activity WHERE lead_ref = ? AND organization_id = ? ORDER BY created_at DESC LIMIT 100`)
        .bind(leadRef, auth.tenantId).all(),
      env.DB.prepare(`SELECT l.customer_id, r.data_json FROM lead_enquiry_customer_links l
        LEFT JOIN tenant_records r ON r.record_id = l.customer_id AND r.organization_id = l.organization_id AND r.collection = 'customers'
        WHERE l.lead_ref = ? AND l.organization_id = ?`).bind(leadRef, auth.tenantId).first<{customer_id:string;data_json:string|null}>()
    ]);
    if (role === 'EXECUTIVE' || role === 'FOUNDER') {
      delete (lead as Record<string, unknown>).customer_phone;
      delete (lead as Record<string, unknown>).customer_email;
    }
    return json({ success: true, enquiry: lead, activity: activity.results, customer: link?.data_json ? JSON.parse(link.data_json) : null, customerId: link?.customer_id || null });
  }

  const enquiryNoteMatch = path.match(/^\/api\/staff\/enquiries\/([^/]+)\/notes$/);
  if (method === 'POST' && enquiryNoteMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'enquiries.manage')) {
      return json({ success: false, error: 'Your role cannot add internal customer notes.' }, 403);
    }
    const leadRef = decodeURIComponent(enquiryNoteMatch[1]);
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note || note.length > 3000) return json({ success: false, error: 'Enter a note of 1 to 3,000 characters.' }, 400);
    const exists = await env.DB.prepare(`SELECT lead_ref FROM lead_enquiries
      WHERE lead_ref = ? AND (organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform'))`)
      .bind(leadRef, auth.tenantId, auth.tenantId).first();
    if (!exists) return json({ success: false, error: 'Enquiry not found.' }, 404);
    const now = new Date().toISOString();
    const activityId = createRecordId('HYN-ACT');
    await env.DB.prepare(`INSERT INTO lead_enquiry_activity
      (activity_id, lead_ref, organization_id, actor_user_id, action, note, created_at)
      VALUES (?, ?, ?, ?, 'NOTE_ADDED', ?, ?)`)
      .bind(activityId, leadRef, auth.tenantId, auth.user.user_id, note, now).run();
    return json({ success: true, activityId, createdAt: now }, 201);
  }

  const convertEnquiryMatch = path.match(/^\/api\/staff\/enquiries\/([^/]+)\/convert$/);
  if (method === 'POST' && convertEnquiryMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'customers.manage')) {
      return json({ success: false, error: 'Customer conversion is restricted to authorized Sales, Operations and administrators.' }, 403);
    }
    const leadRef = decodeURIComponent(convertEnquiryMatch[1]);
    const existing = await env.DB.prepare(`SELECT customer_id FROM lead_enquiry_customer_links
      WHERE lead_ref = ? AND organization_id = ?`).bind(leadRef, auth.tenantId)
      .first<{customer_id:string}>();
    if (existing) return json({ success: true, alreadyConverted: true, customerId: existing.customer_id });
    const lead = await env.DB.prepare(`SELECT * FROM lead_enquiries
      WHERE lead_ref = ? AND (organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform'))`).bind(leadRef, auth.tenantId, auth.tenantId).first<{
        lead_ref:string; customer_name:string; customer_phone:string; customer_email:string;
        requested_service:string; customer_request:string; county:string; town:string; follow_up_status:string;
      }>();
    if (!lead) return json({ success: false, error: 'Enquiry not found.' }, 404);
    const customerId = createRecordId('HYN-CUS');
    const now = new Date().toISOString();
    const customer = {
      customerId, purchaserName: lead.customer_name, purchaserPhone: lead.customer_phone,
      purchaserEmail: lead.customer_email, installationRecipient: lead.customer_name,
      installationLocation: [lead.town, lead.county].filter(Boolean).join(', '),
      county: lead.county, town: lead.town, requestedService: lead.requested_service,
      originalEnquiryRef: lead.lead_ref, customerRequest: lead.customer_request,
      createdDate: now.slice(0,10), lifecycleStatus: 'Prospect converted'
    };
    const matchedContact = lead.customer_email
      ? await env.DB.prepare(`SELECT contact_id FROM crm_contacts
          WHERE organization_id = ? AND lower(trim(email)) = lower(trim(?))
          ORDER BY created_at ASC LIMIT 1`)
          .bind(auth.tenantId, lead.customer_email).first<{contact_id:string}>()
      : null;
    const contactId = matchedContact?.contact_id || createRecordId('HYN-CON');
    const websiteTagId = 'HYN-TAG-WEBSITE';
    const statements = [
      env.DB.prepare(`INSERT INTO tenant_records
        (tenant_id, organization_id, collection, record_id, data_json, created_at, updated_at)
        VALUES (?, ?, 'customers', ?, ?, ?, ?)`).bind(auth.tenantId, auth.tenantId, customerId, JSON.stringify(customer), now, now),
      env.DB.prepare(`INSERT INTO lead_enquiry_customer_links
        (lead_ref, organization_id, customer_id, created_by, created_at)
        VALUES (?, ?, ?, ?, ?)`).bind(leadRef, auth.tenantId, customerId, auth.user.user_id, now),
      matchedContact
        ? env.DB.prepare(`UPDATE crm_contacts SET customer_record_id = COALESCE(customer_record_id, ?), lifecycle_stage = 'Customer', updated_at = ? WHERE contact_id = ? AND organization_id = ?`).bind(customerId, now, contactId, auth.tenantId)
        : env.DB.prepare(`INSERT INTO crm_contacts(contact_id,tenant_id,organization_id,customer_record_id,first_name,last_name,email,phone,lifecycle_stage,source,created_by,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?, 'Customer','Website',?,?,?)`).bind(contactId,auth.tenantId,auth.tenantId,customerId,
            lead.customer_name.trim().split(/\\s+/).slice(0,1)[0] || lead.customer_name,
            lead.customer_name.trim().split(/\\s+/).slice(1).join(' ') || null,lead.customer_email,lead.customer_phone,auth.user.user_id,now,now),
      env.DB.prepare(`INSERT OR IGNORE INTO crm_tags(tag_id,tenant_id,organization_id,name,colour,created_by,created_at)
        VALUES(?,?,?,'Website Enquiry','#BB0D15',?,?)`).bind(websiteTagId,auth.tenantId,auth.tenantId,auth.user.user_id,now),
      env.DB.prepare(`INSERT OR IGNORE INTO crm_contact_tags(contact_id,tag_id,organization_id,created_by,created_at)
        VALUES(?,?,?,?,?)`).bind(contactId,websiteTagId,auth.tenantId,auth.user.user_id,now),
      env.DB.prepare(`INSERT OR IGNORE INTO crm_contact_enquiries(organization_id,contact_id,lead_ref,created_at)
        VALUES(?,?,?,?)`).bind(auth.tenantId,contactId,leadRef,now),
      env.DB.prepare(`UPDATE lead_enquiries SET follow_up_status = 'Converted', updated_at = ?
        WHERE lead_ref = ? AND (organization_id = ? OR (organization_id IS NULL AND ? = 'hynova-platform'))`).bind(now, leadRef, auth.tenantId, auth.tenantId),
      env.DB.prepare(`INSERT INTO lead_enquiry_activity
        (activity_id, lead_ref, organization_id, actor_user_id, action, previous_status, new_status, note, created_at)
        VALUES (?, ?, ?, ?, 'CUSTOMER_CREATED', ?, 'Converted', ?, ?)`).bind(createRecordId('HYN-ACT'), leadRef,
          auth.tenantId, auth.user.user_id, lead.follow_up_status, `Customer record created: ${customerId}; linked contact: ${contactId}`, now)
    ];
    await env.DB.batch(statements);
    return json({ success: true, customer, customerId, leadRef, status: 'Converted' }, 201);
  }

  if (path === '/api/staff/workspace/finance' && method === 'GET') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'invoices.view')
      || !hasHynovaPermission(role, 'payments.view')) {
      return json({ success: false, error: 'Finance records are restricted to authorised Finance and Owner roles.' }, 403);
    }
    const [invoices, payments] = await Promise.all([
      env.DB.prepare(`SELECT invoice_id, invoice_number, quote_ref, amount_kes, deposit_amount_kes,
        currency, status, created_at FROM invoices
        WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC LIMIT 200`)
        .bind(auth.tenantId, auth.tenantId).all(),
      env.DB.prepare(`SELECT p.payment_id, p.invoice_id, i.invoice_number, p.reference,
        p.amount_kes, p.payment_type, p.status, p.created_at, p.updated_at
        FROM payment_attempts p JOIN invoices i ON i.invoice_id = p.invoice_id
        WHERE p.tenant_id = ? ORDER BY p.created_at DESC LIMIT 200`)
        .bind(auth.tenantId).all()
    ]);
    return json({ success: true, invoices: invoices.results, payments: payments.results });
  }

  if (method === 'GET' && path === '/api/sheets/worksheets') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !auth.role) return json({ success: false, error: 'An active tenant membership is required.' }, 403);
    const customer = auth.role === 'CUSTOMER';
    if (!customer && !hasHynovaPermission(auth.role, 'workspace.view')) return json({ success: false, error: 'Your role cannot view operational records.' }, 403);

    const organizationId = customer ? null : auth.tenantId;
    const rawData: Record<string, unknown[]> = {
      customers: await readTenantRecords(env, auth.tenantId, organizationId, 'customers'),
      jobs: await readTenantRecords(env, auth.tenantId, organizationId, 'jobs'),
      siteSurveys: await readTenantRecords(env, auth.tenantId, organizationId, 'siteSurveys'),
      technicians: customer ? [] : await readTenantRecords(env, auth.tenantId, organizationId, 'technicians'),
      quotes: await readTenantRecords(env, auth.tenantId, organizationId, 'quotes'),
      dispatches: customer ? [] : await readTenantRecords(env, auth.tenantId, organizationId, 'dispatches'),
      orders: await readTenantRecords(env, auth.tenantId, organizationId, 'orders'),
      signoffs: customer ? [] : await readTenantRecords(env, auth.tenantId, organizationId, 'signoffs'),
      payments: customer ? [] : await readTenantRecords(env, auth.tenantId, organizationId, 'payments'),
      maintenance: await readTenantRecords(env, auth.tenantId, organizationId, 'maintenance'),
      warranties: await readTenantRecords(env, auth.tenantId, organizationId, 'warranties'),
      support: await readTenantRecords(env, auth.tenantId, organizationId, 'support')
    };
    const data = customer ? rawData : shapeWorkspaceCollections(getEffectiveWorkspaceRole(auth), auth.user.user_id, auth.user.email, rawData);
    return json({ success: true, data, isConnectedToGoogle: false });
  }

  if (method === 'POST' && path === '/api/sheets/customer/register') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (auth.role !== 'CUSTOMER') {
      const denied = requirePermission(auth, 'customers.manage');
      if (denied) return denied;
    }
    if (!auth.tenantId || !auth.role) return json({ success: false, error: 'An active tenant membership is required.' }, 403);
    const customerRole = auth.role === 'CUSTOMER';
    if (!customerRole && !['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role)) {
      return json({ success: false, error: 'Your organization role cannot register customers.' }, 403);
    }
    const purchaserName = customerRole ? auth.user.display_name || 'Customer' : typeof body.purchaserName === 'string' ? body.purchaserName.trim() : '';
    const purchaserPhone = customerRole ? auth.user.phone || '' : typeof body.purchaserPhone === 'string' ? body.purchaserPhone.trim() : '';
    if (!purchaserName || !purchaserPhone) return json({ success: false, error: 'A customer name and phone number are required.' }, 400);
    const customer = {
      customerId: createRecordId('HYN-CUS'),
      purchaserName,
      purchaserPhone,
      purchaserEmail: customerRole ? auth.user.email || '' : typeof body.purchaserEmail === 'string' ? body.purchaserEmail.trim().slice(0, 254) : '',
      installationRecipient: typeof body.installationRecipient === 'string' ? body.installationRecipient.trim().slice(0, 160) : purchaserName,
      installationLocation: typeof body.installationLocation === 'string' ? body.installationLocation.trim().slice(0, 500) : '',
      propertyType: typeof body.propertyType === 'string' ? body.propertyType.trim().slice(0, 120) : '',
      createdDate: new Date().toISOString().slice(0, 10)
    };
    const organizationId = customerRole ? await getPlatformOrganization(env) : auth.tenantId;
    if (customerRole && !organizationId) {
      return json({ success: false, error: 'The HYNOVA service organization is not configured for this preview.' }, 503);
    }
    await saveTenantRecord(env, auth.tenantId, organizationId, 'customers', customer.customerId, customer);
    return json({ success: true, customer });
  }

  const customerStatusMatch = path.match(/^\/api\/sheets\/customer\/([^/]+)\/status$/);
  if (method === 'PATCH' && customerStatusMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const denied = requirePermission(auth, 'customers.manage');
    if (denied) return denied;
    if (!auth.tenantId) return json({ success: false, error: 'An active tenant membership is required.' }, 403);
    const customerId = decodeURIComponent(customerStatusMatch[1]);
    const status = typeof body.status === 'string' ? body.status.trim() : '';
    if (!['New','Active','Completed'].includes(status)) return json({ success: false, error: 'Choose New, Active or Completed.' }, 400);
    const record = await env.DB.prepare(`SELECT tenant_id, organization_id, data_json FROM tenant_records
      WHERE record_id = ? AND collection = 'customers' AND (tenant_id = ? OR organization_id = ?) LIMIT 1`)
      .bind(customerId, auth.tenantId, auth.tenantId).first<{tenant_id:string;organization_id:string|null;data_json:string}>();
    if (!record) return json({ success: false, error: 'Customer record not found.' }, 404);
    let customer: Record<string, unknown>;
    try { customer = JSON.parse(record.data_json) as Record<string, unknown>; }
    catch { return json({ success: false, error: 'Customer record could not be read.' }, 500); }
    customer.lifecycleStatus = status;
    customer.statusUpdatedAt = new Date().toISOString();
    const previousStatus=String(customer.lifecycleStatus||customer.status||'New');
    const updated = await env.DB.prepare(`UPDATE tenant_records SET data_json = ?, updated_at = ?
      WHERE record_id = ? AND collection = 'customers' AND tenant_id = ?`).bind(JSON.stringify(customer), customer.statusUpdatedAt, customerId, record.tenant_id).run();
    if (!updated.meta.changes) return json({ success: false, error: 'Customer record could not be updated.' }, 409);
    await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,details,visibility,actor_user_id,created_at) VALUES (?,?,?,'contact',?,'LIFECYCLE_CHANGED',?,?, 'internal',?,?)").bind(createRecordId('HYN-ACT'),auth.tenantId,auth.tenantId,customerId,'Customer lifecycle changed',previousStatus+' → '+status,auth.user.user_id,customer.statusUpdatedAt).run();
    return json({ success: true, customerId, status });
  }

  const customerNoteMatch = path.match(/^\/api\/sheets\/customer\/([^/]+)\/notes$/);
  if (method === 'POST' && customerNoteMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const denied = requirePermission(auth, 'customers.manage');
    if (denied) return denied;
    if (!auth.tenantId) return json({ success: false, error: 'An active tenant membership is required.' }, 403);
    const customerId = decodeURIComponent(customerNoteMatch[1]);
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (!note || note.length > 3000) return json({ success: false, error: 'Enter a note of 1 to 3,000 characters.' }, 400);
    const record = await env.DB.prepare(`SELECT tenant_id, organization_id, data_json FROM tenant_records
      WHERE record_id = ? AND collection = 'customers' AND (tenant_id = ? OR organization_id = ?) LIMIT 1`)
      .bind(customerId, auth.tenantId, auth.tenantId).first<{tenant_id:string;organization_id:string|null;data_json:string}>();
    if (!record) return json({ success: false, error: 'Customer record not found.' }, 404);
    let customer: Record<string, unknown>;
    try { customer = JSON.parse(record.data_json) as Record<string, unknown>; }
    catch { return json({ success: false, error: 'Customer record could not be read.' }, 500); }
    const notes = Array.isArray(customer.internalNotes) ? customer.internalNotes as Array<Record<string, unknown>> : [];
    const createdAt = new Date().toISOString();
    notes.unshift({ noteId: createRecordId('HYN-NOTE'), note, actorUserId: auth.user.user_id, actorEmail: auth.user.email || '', createdAt });
    customer.internalNotes = notes.slice(0, 100);
    const updated = await env.DB.prepare(`UPDATE tenant_records SET data_json = ?, updated_at = ?
      WHERE record_id = ? AND collection = 'customers' AND tenant_id = ?`).bind(JSON.stringify(customer), createdAt, customerId, record.tenant_id).run();
    if (!updated.meta.changes) return json({ success: false, error: 'Customer record could not be updated.' }, 409);
    await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,details,visibility,actor_user_id,created_at) VALUES (?,?,?,'contact',?,'NOTE','Internal customer note added',?,'internal',?,?)").bind(createRecordId('HYN-ACT'),auth.tenantId,auth.tenantId,customerId,note,auth.user.user_id,createdAt).run();
    return json({ success: true, customerId, createdAt }, 201);
  }

  if (method === 'POST' && path === '/api/sheets/quote/create') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (auth.role !== 'CUSTOMER') {
      const denied = requirePermission(auth, 'quotes.prepare');
      if (denied) return denied;
    }
    if (!auth.tenantId || !['CUSTOMER', 'OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Customer or sales authorization is required to create a quote.' }, 403);
    }
    const projectScope = typeof body.projectScope === 'string' ? body.projectScope.trim().slice(0, 2000) : '';
    const hardware = Number(body.hardwareSubtotalKES);
    const labour = Number(body.labourKES);
    if (!projectScope || !Number.isSafeInteger(hardware) || hardware < 0 || !Number.isSafeInteger(labour) || labour < 0) {
      return json({ success: false, error: 'A project scope and non-negative whole-number costs are required.' }, 400);
    }
    const subtotal = hardware + labour;
    const vat = Math.round(subtotal * 0.16);
    const total = subtotal + vat;
    if (total < 5000) return json({ success: false, error: 'The minimum permitted project budget is KES 5,000.' }, 400);
    const quoteRef = createRecordId('HYN-Q');
    const organizationId = auth.role === 'CUSTOMER' ? await getPlatformOrganization(env) : auth.tenantId;
    if (auth.role === 'CUSTOMER' && !organizationId) {
      return json({ success: false, error: 'The HYNOVA service organization is not configured for this preview.' }, 503);
    }
    const purchaserName = auth.role === 'CUSTOMER'
      ? auth.user.display_name || 'Customer'
      : typeof body.purchaserName === 'string' ? body.purchaserName.trim().slice(0, 160) : auth.user.display_name || 'Customer';
    const createdAt = new Date().toISOString();
    const quote = {
      quoteRef, purchaserName, quoteDate: createdAt.slice(0, 10),
      salesRep: auth.role === 'CUSTOMER' ? 'HYNOVA' : auth.user.display_name || auth.user.email || 'HYNOVA',
      projectScope, validity: '30 Days',
      terms: typeof body.terms === 'string' ? body.terms.trim().slice(0, 1000) : 'Milestone Escrow: 40% Mobilization, 40% Delivery, 20% Signoff',
      hardwareSubtotalKES: hardware, labourKES: labour, vatKES: vat, grandTotalKES: total, status: 'Active Quote'
    };
    await env.DB.batch([
      env.DB.prepare(`
      INSERT INTO quotes
        (quote_ref, tenant_id, organization_id, user_id, purchaser_name, project_scope,
         hardware_subtotal_kes, labour_kes, vat_kes, grand_total_kes, status, created_at, raw_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(quoteRef, auth.tenantId, organizationId, auth.user.user_id, purchaserName, projectScope,
        hardware, labour, vat, total, quote.status, createdAt, JSON.stringify(quote)),
      env.DB.prepare(`
        INSERT INTO tenant_records
          (tenant_id, organization_id, collection, record_id, data_json, created_at, updated_at)
        VALUES (?, ?, 'quotes', ?, ?, ?, ?)
      `).bind(auth.tenantId, organizationId, quoteRef, JSON.stringify(quote), createdAt, createdAt)
    ]);
    return json({ success: true, quote });
  }

  if (method === 'POST' && path === '/api/sheets/site-survey/book') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (auth.role !== 'CUSTOMER') {
      const denied = requirePermission(auth, 'enquiries.manage');
      if (denied) return denied;
    }
    if (!auth.tenantId || !['CUSTOMER', 'OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Customer or operations authorization is required to book a site survey.' }, 403);
    }
    const siteLocation = typeof body.siteLocation === 'string' ? body.siteLocation.trim().slice(0, 500) : '';
    const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : '';
    if (!siteLocation || !customerId) return json({ success: false, error: 'Customer ID and site location are required.' }, 400);
    const ownedCustomer = await env.DB.prepare(`
      SELECT record_id FROM tenant_records
      WHERE tenant_id = ? AND collection = 'customers' AND record_id = ?
    `).bind(auth.tenantId, customerId).first();
    if (!ownedCustomer && auth.role === 'CUSTOMER') return json({ success: false, error: 'Customer record was not found in your account.' }, 404);
    const survey = {
      surveyId: createRecordId('HYN-SUR'),
      customerId, siteLocation, distanceKm: Number.isFinite(Number(body.distanceKm)) ? Math.max(0, Math.min(10000, Number(body.distanceKm))) : 15,
      siteComplexity: typeof body.siteComplexity === 'string' ? body.siteComplexity.slice(0, 120) : 'Standard',
      surveyFeeKES: 3000,
      assessingTechnician: typeof body.assessingTechnician === 'string' ? body.assessingTechnician.slice(0, 160) : 'Awaiting Assignment',
      surveyStatus: 'Submitted & Awaiting Site Visit',
      engineeringFindingsSummary: typeof body.engineeringFindingsSummary === 'string' ? body.engineeringFindingsSummary.slice(0, 2000) : '',
      associatedJobId: typeof body.associatedJobId === 'string' ? body.associatedJobId.slice(0, 80) : 'Pending'
    };
    const organizationId = auth.role === 'CUSTOMER' ? await getPlatformOrganization(env) : auth.tenantId;
    if (auth.role === 'CUSTOMER' && !organizationId) {
      return json({ success: false, error: 'The HYNOVA service organization is not configured for this preview.' }, 503);
    }
    await saveTenantRecord(env, auth.tenantId, organizationId, 'siteSurveys', survey.surveyId, survey);
    return json({ success: true, survey });
  }

  if (method === 'POST' && path === '/api/sheets/job/create') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const denied = requirePermission(auth, 'projects.manage');
    if (denied) return denied;
    if (!auth.tenantId || !['OWNER', 'ADMIN', 'SALES', 'DISPATCH', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Operations authorization is required to create a job.' }, 403);
    }
    const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : '';
    const serviceId = typeof body.serviceId === 'string' ? body.serviceId.trim() : '';
    if (!customerId || !serviceId) return json({ success: false, error: 'Customer ID and service ID are required.' }, 400);
    const customer = await env.DB.prepare(`
      SELECT record_id FROM tenant_records
      WHERE tenant_id = ? AND collection = 'customers' AND record_id = ?
    `).bind(auth.tenantId, customerId).first();
    if (!customer) return json({ success: false, error: 'Customer record was not found in this organization.' }, 404);
    const jobId = createRecordId('HYN-JOB');
    const job = {
      jobId, customerId, serviceId,
      hardwareValueKES: Math.max(0, Math.round(Number(body.hardwareValueKES) || 0)),
      labourValueKES: Math.max(0, Math.round(Number(body.labourValueKES) || 0)),
      logisticsValueKES: Math.max(0, Math.round(Number(body.logisticsValueKES) || 0)),
      surveyFeeKES: Math.max(0, Math.round(Number(body.surveyFeeKES) || 0)),
      crewSize: Math.max(1, Math.min(100, Math.round(Number(body.crewSize) || 1))),
      estDays: Math.max(1, Math.min(365, Math.round(Number(body.estDays) || 1))),
      lifecycleStatus: 'Queued for Dispatch'
    };
    await saveTenantRecord(env, auth.tenantId, auth.tenantId, 'jobs', jobId, job);
    return json({ success: true, job });
  }

  if (method === 'POST' && path === '/api/technicians/create') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const denied = requirePermission(auth, 'technicians.manage');
    if (denied) return denied;
    if (!auth.tenantId || !['OWNER', 'ADMIN', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Organization administrator access is required to create technicians.' }, 403);
    }
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 160) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
    const baseCounty = typeof body.baseCounty === 'string' ? body.baseCounty.trim().slice(0, 120) : '';
    if (!fullName || !phone || !baseCounty) return json({ success: false, error: 'Name, phone number, and base county are required.' }, 400);
    const technician = {
      ...body,
      technicianId: createRecordId('HYTECH'),
      fullName, phone, baseCounty,
      status: typeof body.status === 'string' && ['Active', 'Inactive', 'Onboarding'].includes(body.status) ? body.status : 'Onboarding',
      availability: 'Unavailable'
    };
    await saveTenantRecord(env, auth.tenantId, auth.tenantId, 'technicians', technician.technicianId, technician);
    return json({ success: true, technician });
  }

  if (method === 'POST' && path === '/api/sheets/sync') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Organization authorization is required to synchronize Sheets.' }, 403);
    }
    return json({
      success: true,
      isConnectedToGoogle: false,
      message: 'D1 is the active data store. Google Sheets synchronization is not yet configured for this Cloudflare deployment.'
    }, 501);
  }

  if (method === 'POST' && path === '/api/sheets/privileged/append-row') {
    return json({ success: false, error: 'Direct Google Sheets writes are disabled until server-side OAuth synchronization is configured.' }, 501);
  }

  if (method === 'POST' && path === '/api/finance/invoices') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (isFounderIdentity(auth) || !auth.tenantId || !['OWNER', 'ADMIN', 'FINANCE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Finance or organization administrator access is required to issue invoices.' }, 403);
    }
    const quoteRef = typeof body.quoteRef === 'string' ? body.quoteRef.trim() : '';
    const requestedDepositAmountKes = body.depositAmountKes === undefined || body.depositAmountKes === null || body.depositAmountKes === ''
      ? null : Number(body.depositAmountKes);
    if (!quoteRef || (requestedDepositAmountKes !== null && (!Number.isSafeInteger(requestedDepositAmountKes) || requestedDepositAmountKes <= 0))) {
      return json({ success: false, error: 'An accepted quote and an optional positive whole-number KES deposit are required.' }, 400);
    }
    const quote = await env.DB.prepare(`SELECT quote_ref, tenant_id, organization_id, user_id, grand_total_kes, status
      FROM quotes WHERE quote_ref = ? AND (tenant_id = ? OR organization_id = ?)`)
      .bind(quoteRef, auth.tenantId, auth.tenantId)
      .first<{ quote_ref: string; tenant_id: string; organization_id: string | null; user_id: string; grand_total_kes: number; status: string }>();
    if (!quote) return json({ success: false, error: 'Quote not found in this organization.' }, 404);
    if (quote.status !== 'Accepted') return json({ success: false, error: 'Only accepted quotes can be invoiced.' }, 409);
    const depositAmountKes = Math.round(Number(quote.grand_total_kes) * 0.70);
    if (requestedDepositAmountKes !== null && requestedDepositAmountKes !== depositAmountKes) {
      return json({success:false,error:'HYNOVA’s approved commercial terms require a 70% mobilisation deposit and 30% balance.'},400);
    }
    const existing = await env.DB.prepare('SELECT invoice_id FROM invoices WHERE quote_ref = ?').bind(quoteRef).first<{ invoice_id: string }>();
    if (existing) return json({ success: false, error: 'An invoice already exists for this accepted quote.', invoiceId: existing.invoice_id }, 409);
    const invoiceId = `inv_${randomHex(16)}`;
    const invoiceNumber = `HYN-INV-${randomHex(6).toUpperCase()}`;
    const createdAt = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO invoices
      (invoice_id, invoice_number, tenant_id, organization_id, user_id, quote_ref, amount_kes, deposit_amount_kes, currency, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'KES', 'issued', ?)`)
      .bind(invoiceId, invoiceNumber, quote.tenant_id, quote.organization_id, quote.user_id, quote.quote_ref, quote.grand_total_kes, depositAmountKes, createdAt)
      .run();
    await env.DB.prepare("UPDATE orders SET deposit_required_kes=? WHERE quote_ref=? AND (tenant_id=? OR organization_id=?)")
      .bind(depositAmountKes,quoteRef,auth.tenantId,auth.tenantId).run();
    return json({ success: true, invoice: { invoiceId, invoiceNumber, quoteRef, amountKes: quote.grand_total_kes, depositAmountKes, depositPercent:70, balancePercent:30, status: 'issued', createdAt } }, 201);
  }

  const customerAuth = path.startsWith('/api/customer/');
  if (customerAuth) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !['CUSTOMER', 'OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE', 'FINANCE'].includes(auth.role || '')) {
      return json({ success: false, error: 'An active customer or organization membership is required.' }, 403);
    }
    const tenantId = auth.tenantId;

    if (method === 'GET' && path === '/api/customer/invoices') {
      if (isFounderIdentity(auth) || !['CUSTOMER','OWNER','FINANCE'].includes(auth.role || '')) return json({ success: false, error: 'Invoice and payment details are restricted to the customer, Finance and Owner.' }, 403);
      const invoices = auth.role === 'CUSTOMER'
        ? await env.DB.prepare(`SELECT i.*, COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id = i.invoice_id AND p.status = 'success'), 0) AS paid_kes,
          COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id = i.invoice_id AND p.status = 'pending'), 0) AS pending_kes,
          (SELECT p.checkout_url FROM payment_attempts p WHERE p.invoice_id = i.invoice_id AND p.status = 'pending' ORDER BY p.created_at DESC LIMIT 1) AS pending_checkout_url
          FROM invoices i WHERE i.tenant_id = ? AND i.user_id = ? ORDER BY i.created_at DESC`)
          .bind(tenantId, auth.user.user_id).all()
        : await env.DB.prepare(`SELECT i.*, COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id = i.invoice_id AND p.status = 'success'), 0) AS paid_kes,
          COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id = i.invoice_id AND p.status = 'pending'), 0) AS pending_kes,
          (SELECT p.checkout_url FROM payment_attempts p WHERE p.invoice_id = i.invoice_id AND p.status = 'pending' ORDER BY p.created_at DESC LIMIT 1) AS pending_checkout_url
          FROM invoices i WHERE i.tenant_id = ? OR i.organization_id = ? ORDER BY i.created_at DESC`)
          .bind(tenantId, tenantId).all();
      return json({ success: true, invoices: invoices.results });
    }

    const paymentInitMatch = path.match(/^\/api\/customer\/invoices\/([^/]+)\/payments$/);
    if (method === 'POST' && paymentInitMatch) {
      if (auth.role !== 'CUSTOMER') return json({ success: false, error: 'Only the invoice owner can initiate payment.' }, 403);
      const secretKey = env.PAYSTACK_SECRET_KEY || '';
      if (!secretKey.startsWith('sk_test_')) {
        return json({ success: false, error: 'Paystack test-mode secret key is required.' }, 503);
      }
      const invoiceId = decodeURIComponent(paymentInitMatch[1]);
      if (!auth.user.email) return json({ success: false, error: 'A verified account email is required for Paystack checkout.' }, 400);
      const invoice = await env.DB.prepare(`SELECT invoice_id, invoice_number, amount_kes, deposit_amount_kes, status
        FROM invoices WHERE invoice_id = ? AND tenant_id = ? AND user_id = ?`)
        .bind(invoiceId, tenantId, auth.user.user_id)
        .first<{ invoice_id: string; invoice_number: string; amount_kes: number; deposit_amount_kes: number; status: string }>();
      if (!invoice) return json({ success: false, error: 'Invoice not found.' }, 404);
      if (invoice.status !== 'issued') return json({ success: false, error: 'This invoice is not payable.' }, 409);
      const active = await env.DB.prepare("SELECT reference, amount_kes, checkout_url FROM payment_attempts WHERE invoice_id = ? AND status = 'pending'")
        .bind(invoiceId).first<{ reference: string; amount_kes: number; checkout_url: string | null }>();
      if (active) {
        let verifyResponse: Response;
        let verified: { status?: boolean; data?: { status?: unknown; reference?: unknown; currency?: unknown; amount?: unknown; id?: unknown } };
        try {
          verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(active.reference)}`, {
            headers: { Authorization: `Bearer ${secretKey}` }
          });
          verified = await verifyResponse.json() as typeof verified;
        } catch {
          return active.checkout_url
            ? json({ success: true, reference: active.reference, authorizationUrl: active.checkout_url, resumed: true })
            : json({ success: false, error: 'The existing payment is being reconciled. Retry shortly.' }, 503);
        }
        if (!verifyResponse.ok || verified.status !== true || !verified.data) {
          return active.checkout_url
            ? json({ success: true, reference: active.reference, authorizationUrl: active.checkout_url, resumed: true })
            : json({ success: false, error: 'The existing payment is being reconciled. Retry shortly.' }, 503);
        }
        const expectedPayment = { reference: active.reference, amountKes: active.amount_kes };
        if (!isMatchingPaystackTransaction(verified.data, expectedPayment)) {
          return json({ success: false, error: 'Paystack returned details that do not match the pending invoice payment.' }, 502);
        }
        if (verified.data.status === 'success') {
          await recordVerifiedPaystackSuccess(env, active.reference, invoiceId, verified.data.id);
          return json({ success: true, status: 'success', reference: active.reference, reconciled: true });
        }
        if (isTerminalUnpaidPaystackTransaction(verified.data)) {
          await env.DB.prepare("UPDATE payment_attempts SET status = 'failed', updated_at = ? WHERE reference = ? AND status = 'pending'")
            .bind(new Date().toISOString(), active.reference).run();
          const currentInvoice = await env.DB.prepare('SELECT status, amount_kes FROM invoices WHERE invoice_id = ? AND tenant_id = ? AND user_id = ?')
            .bind(invoiceId, tenantId, auth.user.user_id).first<{ status: string; amount_kes: number }>();
          const currentPaid = await env.DB.prepare("SELECT COALESCE(SUM(amount_kes), 0) AS paid_kes FROM payment_attempts WHERE invoice_id = ? AND status = 'success'")
            .bind(invoiceId).first<{ paid_kes: number }>();
          if (!currentInvoice || currentInvoice.status !== 'issued' || Number(currentPaid?.paid_kes || 0) >= currentInvoice.amount_kes) {
            return json({ success: true, status: 'success', reference: active.reference, reconciled: true });
          }
          return json({ success: true, retryAllowed: true, reference: active.reference });
        }
        return active.checkout_url
          ? json({ success: true, reference: active.reference, authorizationUrl: active.checkout_url, resumed: true })
          : json({ success: false, error: 'Paystack still reports this payment in progress. Retry shortly.' }, 409);
      }
      const totals = await env.DB.prepare(`SELECT COALESCE(SUM(amount_kes), 0) AS paid_kes
        FROM payment_attempts WHERE invoice_id = ? AND status = 'success'`).bind(invoiceId).first<{ paid_kes: number }>();
      const paidKes = Number(totals?.paid_kes || 0);
      let amountKes = 0;
      let paymentType: 'deposit' | 'balance';
      if (body.type === 'deposit' && paidKes === 0) {
        amountKes = invoice.deposit_amount_kes;
        paymentType = 'deposit';
      } else if (body.type === 'balance' && paidKes > 0 && paidKes < invoice.amount_kes) {
        amountKes = invoice.amount_kes - paidKes;
        paymentType = 'balance';
      } else {
        return json({ success: false, error: 'Choose the available deposit or balance payment for this invoice.' }, 400);
      }
      const reference = `HYN${randomHex(18).toUpperCase()}`;
      const paymentId = `pay_${randomHex(16)}`;
      const now = new Date().toISOString();
      try {
        await env.DB.prepare(`INSERT INTO payment_attempts
          (payment_id, invoice_id, tenant_id, user_id, reference, amount_kes, payment_type, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
          .bind(paymentId, invoiceId, tenantId, auth.user.user_id, reference, amountKes, paymentType, now, now).run();
      } catch {
        return json({ success: false, error: 'A payment attempt is already pending. Complete it or wait before retrying.' }, 409);
      }
      let checkout: { status?: boolean; data?: { authorization_url?: string; reference?: string } };
      let authorizationUrl = '';
      try {
        const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: auth.user.email,
            amount: toPaystackSubunits(amountKes),
            currency: 'KES',
            reference,
            callback_url: `${url.origin}/?payment=return&reference=${encodeURIComponent(reference)}`,
            metadata: { invoice_id: invoiceId, invoice_number: invoice.invoice_number, payment_type: paymentType }
          })
        });
        checkout = await paystackResponse.json() as typeof checkout;
        const returnedUrl = checkout.data?.authorization_url;
        if (!paystackResponse.ok || checkout.status !== true || checkout.data?.reference !== reference
          || typeof returnedUrl !== 'string' || !returnedUrl.startsWith('https://checkout.paystack.com/')) {
          throw new Error('Paystack did not return a valid checkout session');
        }
        authorizationUrl = returnedUrl;
      } catch {
        await env.DB.prepare("UPDATE payment_attempts SET status = 'failed', updated_at = ? WHERE reference = ? AND status = 'pending'")
          .bind(new Date().toISOString(), reference).run();
        return json({ success: false, error: 'Paystack test checkout could not be initialized.' }, 502);
      }
      await env.DB.prepare("UPDATE payment_attempts SET checkout_url = ?, updated_at = ? WHERE reference = ? AND status = 'pending'")
        .bind(authorizationUrl, new Date().toISOString(), reference).run();
      return json({ success: true, reference, authorizationUrl, amountKes, paymentType });
    }

    const paymentVerifyMatch = method === 'POST' && path === '/api/customer/payments/verify';
    if (paymentVerifyMatch) {
      if (auth.role !== 'CUSTOMER') return json({ success: false, error: 'Only the invoice owner can verify this payment.' }, 403);
      const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
      if (!reference) return json({ success: false, error: 'Payment reference is required.' }, 400);
      const payment = await env.DB.prepare(`SELECT p.reference, p.amount_kes, p.status, p.invoice_id
        FROM payment_attempts p WHERE p.reference = ? AND p.tenant_id = ? AND p.user_id = ?`)
        .bind(reference, tenantId, auth.user.user_id).first<{ reference: string; amount_kes: number; status: string; invoice_id: string }>();
      if (!payment) return json({ success: false, error: 'Payment reference not found.' }, 404);
      if (payment.status === 'success') return json({ success: true, status: 'success' });
      const secretKey = env.PAYSTACK_SECRET_KEY || '';
      if (!secretKey.startsWith('sk_test_')) return json({ success: false, error: 'Paystack test-mode secret key is not configured.' }, 503);
      const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secretKey}` }
      });
      const result = await response.json() as { status?: boolean; data?: { status?: unknown; reference?: unknown; currency?: unknown; amount?: unknown; id?: unknown } };
      if (!response.ok || result.status !== true || !result.data) return json({ success: false, error: 'Paystack could not verify this payment yet.' }, 502);
      if (result.data.status !== 'success') return json({ success: true, status: payment.status });
      if (!isSuccessfulPaystackTransaction(result.data, { reference, amountKes: payment.amount_kes })) {
        return json({ success: false, error: 'Verified payment details do not match the invoice.' }, 409);
      }
      await recordVerifiedPaystackSuccess(env, reference, payment.invoice_id, result.data.id);
      return json({ success: true, status: 'success' });
    }

    if (method === 'GET' && path === '/api/customer/quotes') {
      if (isFounderIdentity(auth) || (auth.role !== 'CUSTOMER' && !hasHynovaPermission(getEffectiveWorkspaceRole(auth), 'quotes.view'))) return json({ success: false, error: 'Quotation access is restricted.' }, 403);
      const quotes = auth.role === 'CUSTOMER'
        ? await env.DB.prepare('SELECT * FROM quotes WHERE tenant_id = ? ORDER BY created_at DESC').bind(tenantId).all()
        : await env.DB.prepare('SELECT * FROM quotes WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC')
          .bind(tenantId, tenantId).all();
      return json({ success: true, tenantId, count: quotes.results.length, quotes: quotes.results.map((quote) => shapeQuoteForRole(getEffectiveWorkspaceRole(auth), quote as Record<string, unknown>)) });
    }
    const quoteMatch = path.match(/^\/api\/customer\/quotes\/([^/]+)$/);
    if (method === 'GET' && quoteMatch) {
      if (auth.role !== 'CUSTOMER' && !hasHynovaPermission(auth.role, 'quotes.view')) return json({ success: false, error: 'Quotation access is restricted.' }, 403);
      const quoteRef = decodeURIComponent(quoteMatch[1]);
      const quote = auth.role === 'CUSTOMER'
        ? await env.DB.prepare('SELECT * FROM quotes WHERE tenant_id = ? AND quote_ref = ?').bind(tenantId, quoteRef).first()
        : await env.DB.prepare('SELECT * FROM quotes WHERE (tenant_id = ? OR organization_id = ?) AND quote_ref = ?')
          .bind(tenantId, tenantId, quoteRef).first();
      return quote ? json({ success: true, quote: shapeQuoteForRole(getEffectiveWorkspaceRole(auth), quote as Record<string, unknown>) }) : json({ success: false, error: 'Quote not found.' }, 404);
    }
    const quoteStatusMatch = path.match(/^\/api\/customer\/quotes\/([^/]+)\/status$/);
    if (method === 'PATCH' && quoteStatusMatch) {
      const quoteRef = decodeURIComponent(quoteStatusMatch[1]);
      const status = typeof body.status === 'string' ? body.status.trim() : '';
      const customerStatuses = ['Accepted', 'Declined'];
      const staffStatuses = ['Active Quote', 'Expired', 'Converted to Order', 'In Progress', 'Completed'];
      if (auth.role === 'CUSTOMER' ? !customerStatuses.includes(status) : !staffStatuses.includes(status)) {
        return json({ success: false, error: auth.role === 'CUSTOMER'
          ? 'Customers may only accept or decline a quote.'
          : 'An allowed quote status is required.' }, 400);
      }
      if (auth.role !== 'CUSTOMER' && !['OWNER', 'ADMIN', 'SALES', 'OPERATIONS'].includes(auth.role || '')) {
        return json({ success: false, error: 'Your role cannot update quote status.' }, 403);
       if(status==='Active Quote'&&!hasHynovaPermission(String((auth as {role?:string}).role||''),'quotes.approve'))return json({success:false,error:'Management approval permission is required before a quotation can be issued.'},403);
      }
      const quote = auth.role === 'CUSTOMER'
        ? await env.DB.prepare("SELECT quote_ref,tenant_id,organization_id,user_id,purchaser_name,project_scope,grand_total_kes,status FROM quotes WHERE tenant_id=? AND user_id=? AND quote_ref=?")
          .bind(tenantId,auth.user.user_id,quoteRef).first<{quote_ref:string;tenant_id:string;organization_id:string|null;user_id:string;purchaser_name:string;project_scope:string;grand_total_kes:number;status:string}>()
        : await env.DB.prepare("SELECT quote_ref,tenant_id,organization_id,user_id,purchaser_name,project_scope,grand_total_kes,status FROM quotes WHERE (tenant_id=? OR organization_id=?) AND quote_ref=?")
          .bind(tenantId,tenantId,quoteRef).first<{quote_ref:string;tenant_id:string;organization_id:string|null;user_id:string;purchaser_name:string;project_scope:string;grand_total_kes:number;status:string}>();
      if (!quote) return json({success:false,error:'Quote not found.'},404);
      const workflow=await env.DB.prepare("SELECT workflow_id,status,management_approval_required,management_approved_at,management_approved_by FROM project_workflows WHERE quote_ref=? AND organization_id=?")
        .bind(quoteRef,quote.organization_id||quote.tenant_id).first<{workflow_id:string;status:string;management_approval_required:number;management_approved_at:string|null;management_approved_by:string|null}>();
      if(status==='Accepted'&&(!workflow||!canAcceptQuoteWorkflow(workflow.status,workflow.management_approval_required,workflow.management_approved_at,workflow.management_approved_by)))return json({success:false,error:'This quotation has not passed the required management approval workflow.'},409);
       if(status==='Active Quote'&&(!workflow||!['QUOTE_DRAFT','QUOTE_APPROVED'].includes(workflow.status)))return json({success:false,error:'This quotation must be linked to a draft project workflow before it can be issued.'},409);
      const alreadyAccepted=auth.role==='CUSTOMER'&&quote.status==='Accepted'&&status==='Accepted';
      if(auth.role==='CUSTOMER'&&quote.status!=='Active Quote'&&!alreadyAccepted)return json({success:false,error:'This quotation is no longer awaiting your response.'},409);
       if(!alreadyAccepted){
         const approvalAt=new Date().toISOString();
         const statusWrites=[env.DB.prepare("UPDATE quotes SET status=? WHERE quote_ref=? AND status=? AND (tenant_id=? OR organization_id=?)")
           .bind(status,quoteRef,quote.status,tenantId,tenantId)];
         if(status==='Active Quote'&&workflow){
           statusWrites.push(
             env.DB.prepare("UPDATE project_workflows SET status='QUOTE_APPROVED',management_approved_by=COALESCE(management_approved_by,?),management_approved_at=COALESCE(management_approved_at,?),updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('QUOTE_DRAFT','QUOTE_APPROVED')")
               .bind(auth.user.user_id,approvalAt,approvalAt,workflow.workflow_id,quote.organization_id||quote.tenant_id),
             env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) SELECT ?,?,'MANAGEMENT_APPROVED',?,?,? WHERE NOT EXISTS (SELECT 1 FROM project_workflow_events WHERE workflow_id=? AND event_type='MANAGEMENT_APPROVED')")
               .bind(createRecordId('HYN-WFE'),workflow.workflow_id,auth.user.user_id,JSON.stringify({quoteRef,source:'quote_status'}),approvalAt,workflow.workflow_id)
           );
         }
         const updated=await env.DB.batch(statusWrites);
         if(!updated[0]?.meta.changes)return json({success:false,error:'Quotation changed while this action was being processed. Refresh and try again.'},409);
         const raw=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)")
           .bind(quoteRef,tenantId,tenantId).first<{data_json:string}>();
         if(raw){try{const record=JSON.parse(raw.data_json) as Record<string,unknown>;record.status=status;
           await env.DB.prepare("UPDATE tenant_records SET data_json=?,updated_at=? WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)")
             .bind(JSON.stringify(record),approvalAt,quoteRef,tenantId,tenantId).run();
         }catch{/* The normalized quote row remains authoritative if a legacy projection is malformed. */}}
          if(status==='Active Quote'&&quote.status!=='Active Quote'&&workflow){
            const recipient=await env.DB.prepare("SELECT email FROM users WHERE user_id=?").bind(quote.user_id).first<{email:string}>();
            await dispatchWorkflowStageEvent(env,{eventId:createRecordId('HYN-WFE'),tenantId,organizationId:quote.organization_id||quote.tenant_id,entityType:'quote',entityId:quoteRef,previousStage:quote.status,newStage:'Quote issued',actorUserId:auth.user.user_id,portalUrl:new URL(request.url).origin,title:`Quotation issued: ${quoteRef}`,createdAt:approvalAt,externalRecipientEmail:recipient?.email||null,externalRecipientName:quote.purchaser_name,externalAudience:'customer'});
          }
       }
      if (status !== 'Accepted') return json({success:true,quoteRef,status});
      const now = new Date().toISOString();
      const organizationId = quote.organization_id || quote.tenant_id;
      if(workflow){
        await env.DB.prepare("UPDATE project_workflows SET status='CUSTOMER_ACCEPTED',customer_accepted_at=COALESCE(customer_accepted_at,?),deposit_percent=70,deposit_required_kes=?,balance_due_kes=?,updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('QUOTE_APPROVED','CUSTOMER_ACCEPTED')")
          .bind(now,calculateDepositAmountKes(Number(quote.grand_total_kes)),Number(quote.grand_total_kes)-calculateDepositAmountKes(Number(quote.grand_total_kes)),now,workflow.workflow_id,organizationId).run();
      }
      const orderId = createRecordId('HYN-ORD');
      await env.DB.prepare(`
        INSERT OR IGNORE INTO orders
          (order_id,tenant_id,organization_id,user_id,quote_ref,amount_kes,payment_status,escrow_status,deposit_required_kes,created_at)
        VALUES (?,?,?,?,?,?,'Deposit Pending','Unfunded',?,?)
      `).bind(orderId,quote.tenant_id,organizationId,quote.user_id,quoteRef,quote.grand_total_kes,calculateDepositAmountKes(Number(quote.grand_total_kes)),now).run();
      const order = await env.DB.prepare("SELECT order_id FROM orders WHERE quote_ref=? AND organization_id=?")
        .bind(quoteRef,organizationId).first<{order_id:string}>();
      if (!order) return json({success:false,error:'The quote was accepted but its order could not be activated. An administrator can safely retry.'},503);
      const jobId=createRecordId('HYN-JOB');
      await env.DB.prepare(`
        INSERT OR IGNORE INTO jobs (job_id,tenant_id,organization_id,user_id,order_id,site_location,status,created_at)
        VALUES (?,?,?,?,?,?,'Queued for Dispatch',?)
      `).bind(jobId,quote.tenant_id,organizationId,quote.user_id,order.order_id,quote.project_scope,now).run();
      const job=await env.DB.prepare("SELECT job_id FROM jobs WHERE order_id=? AND organization_id=?")
        .bind(order.order_id,organizationId).first<{job_id:string}>();
      if (!job) return json({success:false,error:'The order was created but its delivery job could not be activated. An administrator can safely retry.'},503);
      if(workflow){
        const priorWorkflowEvent=await env.DB.prepare("SELECT event_id FROM project_workflow_events WHERE workflow_id=? AND event_type='CUSTOMER_ACCEPTED' LIMIT 1").bind(workflow.workflow_id).first<{event_id:string}>();
        if(!priorWorkflowEvent)await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?, 'CUSTOMER_ACCEPTED',?,?,?)")
          .bind(createRecordId('HYN-WFE'),workflow.workflow_id,auth.user.user_id,JSON.stringify({quoteRef,orderId:order.order_id,jobId:job.job_id}),now).run();
      }
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO portal_order_project_links (organization_id,order_id,job_id,created_at) VALUES (?,?,?,?)").bind(organizationId,order.order_id,job.job_id,now),
        env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'PROJECT_ACTIVATED',?,?,?)")
          .bind(createRecordId('HYN-LCE'),organizationId,job.job_id,quoteRef,JSON.stringify({quoteRef,orderId:order.order_id}),now),
        env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) SELECT ?,?,?, 'quote',?,'Quote issued','Accepted',?,? WHERE NOT EXISTS (SELECT 1 FROM crm_stage_history WHERE organization_id=? AND entity_type='quote' AND entity_id=? AND to_stage='Accepted')")
          .bind(createRecordId('HYN-STG'),organizationId,organizationId,quoteRef,auth.user.user_id,now,organizationId,quoteRef)
      ]);
      const eventId='HYN-QACCEPT-'+quoteRef;
      const portalUrl=new URL('/',request.url).toString();
      await env.DB.prepare("INSERT OR IGNORE INTO workflow_event_outbox (event_id,tenant_id,organization_id,entity_type,entity_id,previous_stage,new_stage,actor_user_id,event_payload_json,created_at) VALUES (?,?,?,'quote',?,'Quote issued','Accepted',?,?,?)")
        .bind(eventId,organizationId,organizationId,quoteRef,auth.user.user_id,JSON.stringify({title:'Quotation '+quoteRef,portalUrl}),now).run();
      const eventState=await env.DB.prepare("SELECT email_status,notion_status FROM workflow_event_outbox WHERE event_id=?").bind(eventId).first<{email_status:string;notion_status:string}>();
      if(eventState?.email_status!=='sent'||eventState?.notion_status!=='skipped')await dispatchWorkflowStageEvent(env,{eventId,tenantId:organizationId,organizationId,entityType:'quote',entityId:quoteRef,previousStage:'Quote issued',newStage:'Accepted',actorUserId:auth.user.user_id,portalUrl,title:'Quotation '+quoteRef,createdAt:now});
      return json({success:true,quoteRef,status,orderId:order.order_id,jobId:job.job_id,depositRequiredKes:calculateDepositAmountKes(Number(quote.grand_total_kes)),alreadyProcessed:alreadyAccepted},200);
    }
    if (method === 'GET' && path === '/api/customer/orders') {
      if (isFounderIdentity(auth) || !['CUSTOMER','OWNER','FINANCE'].includes(auth.role || '')) return json({ success: false, error: 'Order and payment details are restricted to the customer, Finance and Owner.' }, 403);
      const orders = auth.role === 'CUSTOMER'
        ? await env.DB.prepare('SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC').bind(tenantId).all()
        : await env.DB.prepare('SELECT * FROM orders WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC')
          .bind(tenantId, tenantId).all();
      return json({ success: true, tenantId, orders: orders.results });
    }
    if (method === 'GET' && path === '/api/customer/addresses') {
      if (auth.role !== 'CUSTOMER') return json({ success: false, error: 'Addresses are only available to the customer who owns them.' }, 403);
      const addresses = await env.DB.prepare('SELECT * FROM addresses WHERE tenant_id = ? ORDER BY created_at DESC').bind(tenantId).all();
      return json({ success: true, tenantId, addresses: addresses.results });
    }
    if (method === 'POST' && path === '/api/customer/addresses') {
      if (auth.role !== 'CUSTOMER') return json({ success: false, error: 'Addresses are only available to the customer who owns them.' }, 403);
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      const county = typeof body.county === 'string' ? body.county.trim() : '';
      const estate = typeof body.estateOrLandmark === 'string' ? body.estateOrLandmark.trim() : '';
      if (!label || !county || !estate) return json({ success: false, error: 'label, county, and estateOrLandmark are required.' }, 400);
      const addressId = `addr_${randomHex(12)}`;
      await env.DB.prepare(`
        INSERT INTO addresses (address_id, tenant_id, user_id, label, county, estate_or_landmark, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(addressId, tenantId, auth.user.user_id, label, county, estate, new Date().toISOString()).run();
      const address = await env.DB.prepare('SELECT * FROM addresses WHERE address_id = ? AND tenant_id = ?').bind(addressId, tenantId).first();
      return json({ success: true, address });
    }
    if (method === 'GET' && path === '/api/customer/support') {
      const tickets = auth.role === 'CUSTOMER'
        ? await env.DB.prepare('SELECT * FROM support_tickets WHERE tenant_id = ? ORDER BY created_at DESC').bind(tenantId).all()
        : await env.DB.prepare('SELECT * FROM support_tickets WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC')
          .bind(tenantId, tenantId).all();
      return json({ success: true, tenantId, tickets: tickets.results });
    }
    if (method === 'POST' && path === '/api/customer/support') {
      if (!['CUSTOMER', 'OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
        return json({ success: false, error: 'Your role cannot create support tickets.' }, 403);
      }
      const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!subject || !message || subject.length > 200 || message.length > 10000) {
        return json({ success: false, error: 'A subject (max 200 characters) and message (max 10,000 characters) are required.' }, 400);
      }
      const ticketId = `tkt_${randomHex(12)}`;
      const organizationId = auth.role === 'CUSTOMER' ? await getPlatformOrganization(env) : tenantId;
      if (auth.role === 'CUSTOMER' && !organizationId) {
        return json({ success: false, error: 'The HYNOVA service organization is not configured for this preview.' }, 503);
      }
      await env.DB.prepare(`
        INSERT INTO support_tickets (ticket_id, tenant_id, organization_id, user_id, subject, message, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(ticketId, tenantId, organizationId, auth.user.user_id, subject, message, new Date().toISOString()).run();
      const ticket = await env.DB.prepare('SELECT * FROM support_tickets WHERE ticket_id = ? AND tenant_id = ?').bind(ticketId, tenantId).first();
      return json({ success: true, ticket });
    }
  }


  if (path === '/api/staff/technician-applications' && method === 'GET') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    if (!auth.tenantId || !hasHynovaPermission(role, 'technicians.view') ||
        (auth.tenantId !== 'hynova-platform' && !auth.platformAdmin)) {
      return json({ success:false, error:'Technician applications are restricted to authorised HYNOVA platform staff.' },403);
    }
    const status = url.searchParams.get('status');
    const allowed = ['PENDING REVIEW','UNDER VERIFICATION','APPROVED','REJECTED','ON HOLD'];
    if (status && !allowed.includes(status)) return json({success:false,error:'Invalid application status filter.'},400);
    const rows = await env.DB.prepare(`
      SELECT application_ref, full_name, phone, email, county, town, specialties_json,
        application_json, status, created_at, updated_at, identity_review_status,
        duplicate_of_application_ref
      FROM technician_applications
      WHERE (? IS NULL OR status = ?)
      ORDER BY CASE status WHEN 'PENDING REVIEW' THEN 0 WHEN 'UNDER VERIFICATION' THEN 1 WHEN 'ON HOLD' THEN 2 WHEN 'APPROVED' THEN 3 ELSE 4 END,
        created_at DESC LIMIT 500
    `).bind(status,status).all<Record<string,unknown>>();
    const applications = rows.results.map(row => {
      let application:Record<string,unknown> = {};
      try { application = JSON.parse(String(row.application_json||'{}')) as Record<string,unknown>; } catch {}
      let specialties:unknown[] = [];
      try { specialties = JSON.parse(String(row.specialties_json||'[]')) as unknown[]; } catch {}
      const applicantType = application.applicantType === 'COMPANY' ? 'COMPANY' : 'INDIVIDUAL';
      return {
        applicationRef:String(row.application_ref), applicantType,
        applicantName:String(row.full_name||''),
        companyName:applicantType==='COMPANY'?String(application.companyName||''):'',
        companyRegistrationNumber:applicantType==='COMPANY'?String(application.companyRegistrationNumber||''):'',
        phone:role==='EXECUTIVE'||role==='FOUNDER'?'':String(row.phone||''),
        email:role==='EXECUTIVE'||role==='FOUNDER'?'':String(row.email||''),
        county:String(row.county||''),town:String(row.town||''),
        specialties, experienceYears:application.experienceYears??null,
        experienceSummary:role==='EXECUTIVE'||role==='FOUNDER'?'':String(application.experienceSummary||''),
        projectExperience:application.projectExperience||[],
        status:String(row.status||'PENDING REVIEW'),
        identityReviewStatus:String(row.identity_review_status||''),
        duplicateOfApplicationRef:String(row.duplicate_of_application_ref||''),
        createdAt:String(row.created_at||''),updatedAt:String(row.updated_at||'')
      };
    });
    return json({success:true,count:applications.length,applications});
  }


  // HYNOVA CRM core APIs. Every query is scoped to the authenticated tenant.
  if (path.startsWith('/api/staff/crm/')) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const role = getEffectiveWorkspaceRole(auth);
    const tenantId = auth.tenantId;
    if (!tenantId || !hasHynovaPermission(role, 'workspace.view')) return json({ success:false, error:'Workspace access is required.' },403);
    const now = new Date().toISOString();
    const id = (prefix:string) => createRecordId(prefix);
    const canViewCustomers = hasHynovaPermission(role,'customers.view');
    const canManageCustomers = hasHynovaPermission(role,'customers.manage');
    const canManageProjects = hasHynovaPermission(role,'projects.manage');

    if (path === '/api/staff/crm/notion-sync/health' && method === 'GET') {
      if (!['OWNER','ADMIN','EXECUTIVE','OPERATIONS'].includes(role||'')) return json({success:false,error:'Delivery sync health is restricted.'},403);
      const [queue,links]=await Promise.all([
        env.DB.prepare("SELECT status,COUNT(*) AS count FROM notion_task_sync_outbox WHERE organization_id=? GROUP BY status").bind(tenantId).all<{status:string;count:number}>(),
        env.DB.prepare("SELECT last_sync_status AS status,COUNT(*) AS count FROM notion_task_links WHERE organization_id=? GROUP BY last_sync_status").bind(tenantId).all<{status:string;count:number}>()
      ]);
      const failed=await env.DB.prepare("SELECT sync_event_id,portal_task_id,operation,attempts,last_error,next_attempt_at,created_at FROM notion_task_sync_outbox WHERE organization_id=? AND status='failed' ORDER BY created_at DESC LIMIT 30").bind(tenantId).all();
      const pending=await env.DB.prepare("SELECT COUNT(*) AS count FROM notion_task_sync_outbox WHERE organization_id=? AND status IN ('pending','processing')").bind(tenantId).first<{count:number}>();
      return json({success:true,configured:Boolean(env.NOTION_API_TOKEN),queue:queue.results,links:links.results,failed:failed.results,pending:Number(pending?.count||0)});
    }
    if (path === '/api/staff/crm/notion-sync/user-mappings' && method === 'GET') {
      if (!['OWNER','ADMIN'].includes(role||'')) return json({success:false,error:'Only workspace owners and administrators can view staff identity mappings.'},403);
      const members=await env.DB.prepare(`
        SELECT u.user_id,u.display_name,u.email,tm.role,l.notion_user_id,l.notion_user_url,l.updated_at AS mapped_at
        FROM tenant_memberships tm JOIN users u ON u.user_id=tm.user_id
        LEFT JOIN portal_notion_user_links l ON l.organization_id=tm.tenant_id AND l.user_id=u.user_id
        WHERE tm.tenant_id=? AND tm.status='active'
          AND tm.role IN ('OWNER','ADMIN','SALES','OPERATIONS','DISPATCH','FINANCE','EXECUTIVE')
        ORDER BY CASE WHEN l.notion_user_id IS NULL THEN 1 ELSE 0 END,u.display_name,u.email
      `).bind(tenantId).all<Record<string,unknown>>();
      return json({success:true,members:members.results});
    }
    if (path === '/api/staff/crm/notion-sync/user-mappings' && method === 'DELETE') {
      if (!['OWNER','ADMIN'].includes(role||'')) return json({success:false,error:'Only workspace owners and administrators can remove staff identity mappings.'},403);
      const userId=typeof body.userId==='string'?body.userId.trim():'';
      if (!userId) return json({success:false,error:'Portal user ID is required.'},400);
      const removed=await env.DB.prepare("DELETE FROM portal_notion_user_links WHERE organization_id=? AND user_id=?").bind(tenantId,userId).run();
      return json({success:true,removed:removed.meta.changes>0});
    }
    if (path === '/api/staff/crm/notion-sync/user-mappings' && method === 'POST') {
      if (!['OWNER','ADMIN'].includes(role||'')) return json({success:false,error:'Only workspace owners and administrators can manage staff identity mappings.'},403);
      if (!env.NOTION_API_TOKEN) return json({success:false,error:'NOTION_API_TOKEN is not configured for this Cloudflare environment.'},503);
      const userId=typeof body.userId==='string'?body.userId.trim():'';
      const notionUserId=typeof body.notionUserId==='string'?body.notionUserId.trim():'';
      if (!userId || !notionUserId) return json({success:false,error:'Portal user ID and Notion user ID are required.'},400);
      try {
        const mapping=await linkPortalUserToNotion(env,tenantId,userId,notionUserId);
        return json({success:true,mapping});
      } catch(error) {
        return json({success:false,error:error instanceof Error?error.message:'Could not link Notion user.'},400);
      }
    }
    if (path === '/api/staff/crm/notion-sync/process' && method === 'POST') {
      if (!['OWNER','ADMIN','EXECUTIVE','OPERATIONS'].includes(role||'')) return json({success:false,error:'Only authorised operations administrators can process task synchronisation.'},403);
      if (!env.NOTION_API_TOKEN) return json({success:false,error:'NOTION_API_TOKEN is not configured for this Cloudflare environment.'},503);
      const result=await processNotionTaskSyncQueue(env,Math.max(1,Math.min(25,Number(body.limit)||15)));
      return json({success:true,...result});
    }
    if (path === '/api/staff/crm/notion-sync/import' && method === 'POST') {
      if (!['OWNER','ADMIN','EXECUTIVE','OPERATIONS'].includes(role||'')) return json({success:false,error:'Only authorised operations administrators can import Notion task updates.'},403);
      if (!env.NOTION_API_TOKEN) return json({success:false,error:'NOTION_API_TOKEN is not configured for this Cloudflare environment.'},503);
      const result=await importNotionTaskUpdates(env,Math.max(1,Math.min(50,Number(body.limit)||30)));
      return json({success:true,...result});
    }
    if (path === '/api/staff/crm/workflow-events/retry' && method === 'POST') {
      if (!['OWNER','ADMIN','EXECUTIVE'].includes(role||'')) return json({success:false,error:'Only authorised administrators can retry workflow deliveries.'},403);
      const failed=await env.DB.prepare("SELECT event_id,entity_type,entity_id,previous_stage,new_stage,actor_user_id,event_payload_json,created_at FROM workflow_event_outbox WHERE organization_id=? AND (email_status='failed' OR notion_status='failed') ORDER BY created_at ASC LIMIT 25").bind(tenantId).all<Record<string,unknown>>();
      let retried=0;
      for (const row of failed.results) {
        let payload:Record<string,unknown>={};try{payload=JSON.parse(String(row.event_payload_json||'{}')) as Record<string,unknown>;}catch{}
        const eventType=String(row.entity_type)==='sales_lead'?'lead':String(row.entity_type);
        if (!['lead','technician_application','quote','job'].includes(eventType)) continue;
        await dispatchWorkflowStageEvent(env,{
          eventId:String(row.event_id),tenantId,organizationId:tenantId,
          entityType:eventType as 'lead'|'technician_application'|'quote'|'job',
          entityId:String(row.entity_id),previousStage:String(row.previous_stage||''),
          newStage:String(row.new_stage),actorUserId:String(row.actor_user_id),
          portalUrl:String(payload.portalUrl||new URL('/',request.url).toString()),
          title:String(payload.title||row.entity_id),createdAt:String(row.created_at),
          externalRecipientEmail:payload.externalRecipientEmail?String(payload.externalRecipientEmail):null,
          externalRecipientName:payload.externalRecipientName?String(payload.externalRecipientName):null,
          externalAudience:payload.externalAudience==='customer'||payload.externalAudience==='applicant'?payload.externalAudience:null
        });
        retried++;
      }
      return json({success:true,retried,checked:failed.results.length});
    }

    if (path === '/api/staff/crm/pipelines' && method === 'GET') {
      const canViewLeads=hasHynovaPermission(role,'enquiries.view');
      const canViewTechnicians=hasHynovaPermission(role,'technicians.view') && tenantId==='hynova-platform';
      if(!canViewLeads&&!canViewTechnicians)return json({success:false,error:'Pipeline access is restricted.'},403);
      const canViewSales=canViewLeads&&hasHynovaPermission(role,'quotes.prepare');
      const canViewProjects=hasHynovaPermission(role,'projects.view')||hasHynovaPermission(role,'jobs.view_assigned');
      const pipelines=[
        {id:'sales-enquiries',name:'Sales & enquiries',entityType:'lead',canMove:hasHynovaPermission(role,'enquiries.manage'),stages:['New','Assigned','Contacted','Survey booked','Survey completed','Qualification','Quote preparation','Site survey','Costing','Quote approval','Quote issued','Follow-up','Won','Lost']},
        {id:'technician-onboarding',name:'Technician network',entityType:'technician_application',canMove:true,stages:['Received','Initial review','Documents verification','Technical assessment','Management approval','Vetted','Active','Rejected']},
        {id:'project-delivery',name:'Project delivery',entityType:'job',canMove:canManageProjects||hasHynovaPermission(role,'jobs.manage_dispatch'),stages:['Awaiting deposit','Procurement','Ready for dispatch','Scheduling','Installation','Testing','Handover','Completed','On hold']}
      ];
      const [leadRows,technicianRows,salesRows,jobRows]=await Promise.all([
        canViewLeads?env.DB.prepare("SELECT l.lead_ref AS id,l.customer_name AS title,l.customer_email AS email,l.customer_phone AS phone,l.requested_service AS subtitle,l.county,l.town,COALESCE((SELECT h.to_stage FROM crm_stage_history h WHERE h.organization_id=? AND h.entity_type='lead' AND h.entity_id=l.lead_ref ORDER BY h.created_at DESC LIMIT 1),CASE l.follow_up_status WHEN 'Survey Requested' THEN 'Survey booked' WHEN 'Survey Booked' THEN 'Survey booked' WHEN 'Survey Completed' THEN 'Survey completed' WHEN 'Quote Prepared' THEN 'Quote preparation' WHEN 'Converted' THEN 'Won' WHEN 'Closed' THEN 'Lost' ELSE l.follow_up_status END) AS stage,(SELECT ce.contact_id FROM crm_contact_enquiries ce WHERE ce.organization_id=? AND ce.lead_ref=l.lead_ref LIMIT 1) AS contactId,l.created_at FROM lead_enquiries l WHERE l.organization_id=? OR (l.organization_id IS NULL AND ?='hynova-platform') ORDER BY l.created_at DESC LIMIT 500").bind(tenantId,tenantId,tenantId,tenantId).all<Record<string,unknown>>().catch(()=>({results:[]})):Promise.resolve({results:[] as Record<string,unknown>[]}),
        canViewTechnicians?env.DB.prepare("SELECT a.application_ref AS id,a.full_name AS title,a.email,a.phone,a.county,a.town,COALESCE((SELECT h.to_stage FROM crm_stage_history h WHERE h.organization_id=? AND h.entity_type='technician_application' AND h.entity_id=a.application_ref ORDER BY h.created_at DESC LIMIT 1),CASE a.status WHEN 'PENDING REVIEW' THEN 'Received' WHEN 'UNDER VERIFICATION' THEN 'Documents verification' WHEN 'APPROVED' THEN 'Vetted' WHEN 'ON HOLD' THEN 'Initial review' ELSE a.status END) AS stage,a.specialties_json,a.application_json,a.created_at FROM technician_applications a ORDER BY a.created_at DESC LIMIT 500").bind(tenantId).all<Record<string,unknown>>().catch(()=>({results:[]})):Promise.resolve({results:[] as Record<string,unknown>[]}),
                Promise.resolve({results:[] as Record<string,unknown>[]}),
        canViewProjects?env.DB.prepare("SELECT j.*,j.job_id AS id,j.site_location AS title,COALESCE((SELECT h.to_stage FROM crm_stage_history h WHERE h.organization_id=? AND h.entity_type='job' AND h.entity_id=j.job_id ORDER BY h.created_at DESC LIMIT 1),CASE j.status WHEN 'Queued for Dispatch' THEN 'Awaiting deposit' WHEN 'Assigned' THEN 'Scheduling' WHEN 'In Progress' THEN 'Installation' WHEN 'On Hold' THEN 'On hold' ELSE j.status END) AS stage,(SELECT ce.contact_id FROM orders o JOIN project_workflows w ON w.quote_ref=o.quote_ref AND w.organization_id=? JOIN crm_contact_enquiries ce ON ce.organization_id=w.organization_id AND ce.lead_ref=w.lead_ref WHERE o.order_id=j.order_id LIMIT 1) AS contactId,j.technician_id,j.created_at FROM jobs j WHERE (j.tenant_id=? OR j.organization_id=?) AND (? NOT IN ('DISPATCH','TECHNICIAN') OR j.technician_id=?) ORDER BY j.created_at DESC LIMIT 500").bind(tenantId,tenantId,tenantId,tenantId,role,auth.user.user_id).all<Record<string,unknown>>().catch(()=>({results:[]})):Promise.resolve({results:[] as Record<string,unknown>[]})
      ]);
      const technicianItems:Record<string,unknown>[]=[];
      for(const row of technicianRows.results){
        let app:Record<string,unknown>={};let specialties:unknown[]=[];
        try{app=JSON.parse(String(row.application_json||'{}')) as Record<string,unknown>;}catch{}
        try{specialties=JSON.parse(String(row.specialties_json||'[]')) as unknown[];}catch{}
        const type=app.applicantType==='COMPANY'?'COMPANY':'INDIVIDUAL';
        const email=String(row.email||'').trim().toLowerCase(),phone=String(row.phone||'').trim(),applicantName=String(row.full_name||'');
        let contact=await env.DB.prepare("SELECT contact_id FROM crm_contacts WHERE organization_id=? AND ((?<>'' AND lower(trim(email))=?) OR (?<>'' AND phone=?)) LIMIT 1").bind(tenantId,email,email,phone,phone).first<{contact_id:string}>();
        let companyId:string|null=null;
        if(type==='COMPANY'){
          const companyName=String(app.companyName||'').trim();
          if(companyName){let company=await env.DB.prepare("SELECT company_id FROM crm_companies WHERE organization_id=? AND lower(trim(name))=lower(trim(?)) LIMIT 1").bind(tenantId,companyName).first<{company_id:string}>();if(!company){companyId=id('HYN-COM');await env.DB.prepare("INSERT INTO crm_companies (company_id,tenant_id,organization_id,name,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").bind(companyId,tenantId,tenantId,companyName,auth.user.user_id,String(row.created_at||now),now).run();}else companyId=company.company_id;}
        }
        if(!contact){
          const parts=applicantName.split(/\s+/),contactId=id('HYN-CON');
          await env.DB.prepare("INSERT INTO crm_contacts (contact_id,tenant_id,organization_id,company_id,first_name,last_name,email,phone,lifecycle_stage,source,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?, 'Partner',?,?,?,?)").bind(contactId,tenantId,tenantId,companyId,parts.shift()||'Applicant',parts.join(' '),email||null,phone||null,'Technician application',auth.user.user_id,String(row.created_at||now),now).run();
          contact={contact_id:contactId};
        }else if(companyId){await env.DB.prepare("UPDATE crm_contacts SET company_id=COALESCE(company_id,?),updated_at=? WHERE contact_id=? AND organization_id=?").bind(companyId,now,contact.contact_id,tenantId).run();}
        await env.DB.prepare("INSERT OR IGNORE INTO crm_contact_technician_applications (organization_id,contact_id,application_ref,applicant_type,company_id,created_at) VALUES (?,?,?,?,?,?)").bind(tenantId,contact.contact_id,String(row.application_ref),type,companyId,String(row.created_at||now)).run();
        technicianItems.push({...row,applicantType:type,applicantName,companyName:String(app.companyName||''),companyRegistrationNumber:String(app.companyRegistrationNumber||''),experienceYears:app.experienceYears??null,experienceSummary:role==='EXECUTIVE'||role==='FOUNDER'?'':String(app.experienceSummary||''),projectExperience:Array.isArray(app.projectExperience)?app.projectExperience:[],specialties,contactId:contact.contact_id,title:type==='COMPANY'?String(app.companyName||row.title||'Registered company'):applicantName,subtitle:(specialties as string[]).join(' · '),email:role==='EXECUTIVE'||role==='FOUNDER'?'':row.email,phone:role==='EXECUTIVE'||role==='FOUNDER'?'':row.phone});
      }
      return json({success:true,pipelines:pipelines.filter(p=>p.entityType==='lead'?canViewLeads:p.entityType==='technician_application'?canViewTechnicians:canViewProjects),items:{lead:leadRows.results,technician_application:technicianItems,job:jobRows.results}});
    }
    const pipelineMoveMatch=path.match(/^\/api\/staff\/crm\/pipeline-items\/(lead|technician_application|sales_lead|quote|job)\/([^/]+)\/stage$/);
    if(pipelineMoveMatch&&method==='PATCH'){
      const entityType=pipelineMoveMatch[1],entityId=decodeURIComponent(pipelineMoveMatch[2]);
      const stage=typeof body.stage==='string'?body.stage.trim():'';
      let previousStage='Unassigned';
      let eventTitle=entityId;
      let externalRecipientEmail:string|null=null;
      let externalRecipientName:string|null=null;
      let externalAudience:'customer'|'applicant'|null=null;
      if(entityType==='lead'){
        if(!hasHynovaPermission(role,'enquiries.manage'))return json({success:false,error:'Your role cannot move enquiry stages.'},403);
        const allowed=['New','Assigned','Contacted','Survey booked','Survey completed','Qualification','Quote preparation','Site survey','Costing','Quote approval','Quote issued','Follow-up','Won','Lost'];
        if(!allowed.includes(stage))return json({success:false,error:'Invalid sales or enquiry stage.'},400);
        const salesStages=['Qualification','Quote preparation','Site survey','Costing','Quote approval','Quote issued','Follow-up'];
        if(salesStages.includes(stage)&&!hasHynovaPermission(role,'quotes.prepare'))return json({success:false,error:'Your role cannot manage qualified sales stages.'},403);
        if(stage==='Quote issued'&&!hasHynovaPermission(role,'quotes.approve'))return json({success:false,error:'Management approval is required before a quotation can be issued.'},403);
        const row=await env.DB.prepare("SELECT follow_up_status,customer_name,customer_email FROM lead_enquiries WHERE lead_ref=? AND (organization_id=? OR (organization_id IS NULL AND ?='hynova-platform'))").bind(entityId,tenantId,tenantId).first<{follow_up_status:string;customer_name:string;customer_email:string|null}>();
        if(!row)return json({success:false,error:'Enquiry not found.'},404);
        previousStage=String(row.follow_up_status||'New'); eventTitle=String(row.customer_name||entityId); externalRecipientEmail=String(row.customer_email||'').trim()||null; externalRecipientName=String(row.customer_name||'').trim()||null; externalAudience='customer';
         let workflowApproval:{workflow_id:string;quote_ref:string;status:string}|null=null;
         if(stage==='Quote issued'){
           workflowApproval=await env.DB.prepare("SELECT workflow_id,quote_ref,status FROM project_workflows WHERE lead_ref=? AND organization_id=? ORDER BY created_at DESC LIMIT 1")
             .bind(entityId,tenantId).first<{workflow_id:string;quote_ref:string;status:string}>();
           if(!workflowApproval)return json({success:false,error:'Prepare and link the quotation workflow before issuing a quote for customer acceptance.'},409);
           if(!['QUOTE_DRAFT','QUOTE_APPROVED'].includes(workflowApproval.status))return json({success:false,error:'This project workflow has already progressed beyond quote approval.'},409);
           const linkedQuote=await env.DB.prepare("SELECT quote_ref FROM quotes WHERE quote_ref=? AND (tenant_id=? OR organization_id=?)")
             .bind(workflowApproval.quote_ref,tenantId,tenantId).first<{quote_ref:string}>();
           if(!linkedQuote)return json({success:false,error:'The linked quotation record must exist before management can issue it.'},409);
         }
        const sourceStatus=({'New':'New','Assigned':'Contacted','Contacted':'Contacted','Survey booked':'Survey Booked','Survey completed':'Survey Completed','Qualification':'Contacted','Quote preparation':'Quote Prepared','Site survey':'Survey Requested','Costing':'Quote Prepared','Quote approval':'Quote Prepared','Quote issued':'Quote Prepared','Follow-up':'Quote Prepared','Won':'Converted','Lost':'Closed'} as Record<string,string>)[stage];
        await env.DB.batch([
          env.DB.prepare("UPDATE lead_enquiries SET follow_up_status=?,updated_at=? WHERE lead_ref=? AND (organization_id=? OR (organization_id IS NULL AND ?='hynova-platform'))").bind(sourceStatus,now,entityId,tenantId,tenantId),
          env.DB.prepare("INSERT INTO lead_enquiry_activity (activity_id,lead_ref,organization_id,actor_user_id,action,previous_status,new_status,created_at) VALUES (?,?,?,?,'STATUS_CHANGED',?,?,?)").bind(id('HYN-ACT'),entityId,tenantId,auth.user.user_id,row.follow_up_status,sourceStatus,now),
          env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,'lead',?,?,?, ?,?)").bind(id('HYN-STG'),tenantId,tenantId,entityId,row.follow_up_status,stage,auth.user.user_id,now),
           ...(workflowApproval?[
             env.DB.prepare("UPDATE quotes SET status='Active Quote' WHERE quote_ref=? AND (tenant_id=? OR organization_id=?) AND status NOT IN ('Accepted','Declined','Expired')")
               .bind(workflowApproval.quote_ref,tenantId,tenantId),
             env.DB.prepare("UPDATE project_workflows SET status='QUOTE_APPROVED',management_approved_by=COALESCE(management_approved_by,?),management_approved_at=COALESCE(management_approved_at,?),management_approval_reason=COALESCE(?,management_approval_reason),updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('QUOTE_DRAFT','QUOTE_APPROVED')")
               .bind(auth.user.user_id,now,typeof body.reason==='string'?body.reason.trim().slice(0,500)||null:null,now,workflowApproval.workflow_id,tenantId),
             env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) SELECT ?,?,'MANAGEMENT_APPROVED',?,?,? WHERE NOT EXISTS (SELECT 1 FROM project_workflow_events WHERE workflow_id=? AND event_type='MANAGEMENT_APPROVED')")
               .bind(id('HYN-WFE'),workflowApproval.workflow_id,auth.user.user_id,JSON.stringify({quoteRef:workflowApproval.quote_ref,reason:typeof body.reason==='string'?body.reason.trim().slice(0,500)||null:null}),now,workflowApproval.workflow_id)
           ]:[])
        ]);
         if(workflowApproval){
           const rawQuote=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)")
             .bind(workflowApproval.quote_ref,tenantId,tenantId).first<{data_json:string}>();
           if(rawQuote){try{const record=JSON.parse(rawQuote.data_json) as Record<string,unknown>;record.status='Active Quote';await env.DB.prepare("UPDATE tenant_records SET data_json=?,updated_at=? WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(JSON.stringify(record),now,workflowApproval.quote_ref,tenantId,tenantId).run();}catch{/* Normalized quote status remains authoritative. */}}
         }
      }else if(entityType==='technician_application'){
        if(!hasHynovaPermission(role,'technicians.manage')||tenantId!=='hynova-platform')return json({success:false,error:'Technician onboarding decisions require authorised platform operations staff.'},403);
        const allowed=['Received','Initial review','Documents verification','Technical assessment','Management approval','Vetted','Active','Rejected'];
        if(!allowed.includes(stage))return json({success:false,error:'Invalid technician application stage.'},400);
        const row=await env.DB.prepare("SELECT status,full_name,email FROM technician_applications WHERE application_ref=?").bind(entityId).first<{status:string;full_name:string;email:string|null}>();
        if(!row)return json({success:false,error:'Technician application not found.'},404);
        previousStage=String(row.status||'Received'); eventTitle=String(row.full_name||entityId); externalRecipientEmail=String(row.email||'').trim()||null; externalRecipientName=String(row.full_name||'').trim()||null; externalAudience='applicant';
        await env.DB.batch([env.DB.prepare("UPDATE technician_applications SET status=?,updated_at=? WHERE application_ref=?").bind(stage,now,entityId),env.DB.prepare("INSERT INTO technician_application_audit (audit_id,application_ref,actor_type,actor_ref,action,change_summary_json,created_at) VALUES (?,?, 'ADMIN',?,'STATUS_CHANGED',?,?)").bind(id('HYN-TAU'),entityId,auth.user.user_id,JSON.stringify({from:row.status,to:stage}),now),env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,'technician_application',?,?,?, ?,?)").bind(id('HYN-STG'),tenantId,tenantId,entityId,row.status,stage,auth.user.user_id,now)]);
      }else if(entityType==='sales_lead'){
        if(!hasHynovaPermission(role,'quotes.prepare'))return json({success:false,error:'Your role cannot manage qualified sales opportunities.'},403);
        const allowed=['Qualification','Site survey','Costing','Quote approval','Quote issued','Follow-up','Won','Lost'];
        if(!allowed.includes(stage))return json({success:false,error:'Invalid sales stage.'},400);
        if(stage==='Quote issued'&&!hasHynovaPermission(role,'quotes.approve'))return json({success:false,error:'Management approval is required before a quotation can be issued.'},403);
         const lead=await env.DB.prepare("SELECT lead_ref,customer_name,customer_email FROM lead_enquiries WHERE lead_ref=? AND (organization_id=? OR (organization_id IS NULL AND ?='hynova-platform'))").bind(entityId,tenantId,tenantId).first<{lead_ref:string;customer_name:string;customer_email:string|null}>();
        if(!lead)return json({success:false,error:'Sales enquiry not found.'},404);
        const previous=await env.DB.prepare("SELECT to_stage FROM crm_stage_history WHERE organization_id=? AND entity_type='sales_lead' AND entity_id=? ORDER BY created_at DESC LIMIT 1").bind(tenantId,entityId).first<{to_stage:string}>();
         previousStage=String(previous?.to_stage||'Qualification'); eventTitle=String(lead.customer_name||entityId);externalRecipientEmail=lead.customer_email||null;externalRecipientName=lead.customer_name||null;externalAudience='customer';
         if(stage==='Quote issued'){
           const approvalWorkflow=await env.DB.prepare("SELECT workflow_id,quote_ref,status FROM project_workflows WHERE lead_ref=? AND organization_id=? ORDER BY created_at DESC LIMIT 1").bind(entityId,tenantId).first<{workflow_id:string;quote_ref:string;status:string}>();
           if(!approvalWorkflow)return json({success:false,error:'Prepare and link the quotation workflow before issuing a quote.'},409);
           if(!['QUOTE_DRAFT','QUOTE_APPROVED'].includes(approvalWorkflow.status))return json({success:false,error:'This project workflow has already progressed beyond quote approval.'},409);
           const linkedQuote=await env.DB.prepare("SELECT quote_ref FROM quotes WHERE quote_ref=? AND (tenant_id=? OR organization_id=?)").bind(approvalWorkflow.quote_ref,tenantId,tenantId).first();
           if(!linkedQuote)return json({success:false,error:'The linked quotation record must exist before management can issue it.'},409);
           await env.DB.batch([
             env.DB.prepare("UPDATE quotes SET status='Active Quote' WHERE quote_ref=? AND (tenant_id=? OR organization_id=?) AND status NOT IN ('Accepted','Declined','Expired')").bind(approvalWorkflow.quote_ref,tenantId,tenantId),
             env.DB.prepare("UPDATE project_workflows SET status='QUOTE_APPROVED',management_approved_by=COALESCE(management_approved_by,?),management_approved_at=COALESCE(management_approved_at,?),updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('QUOTE_DRAFT','QUOTE_APPROVED')").bind(auth.user.user_id,now,now,approvalWorkflow.workflow_id,tenantId),
             env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) SELECT ?,?,'MANAGEMENT_APPROVED',?,?,? WHERE NOT EXISTS (SELECT 1 FROM project_workflow_events WHERE workflow_id=? AND event_type='MANAGEMENT_APPROVED')").bind(id('HYN-WFE'),approvalWorkflow.workflow_id,auth.user.user_id,JSON.stringify({quoteRef:approvalWorkflow.quote_ref}),now,approvalWorkflow.workflow_id)
           ]);
             const rawQuote=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(approvalWorkflow.quote_ref,tenantId,tenantId).first<{data_json:string}>();
             if(rawQuote){try{const record=JSON.parse(rawQuote.data_json) as Record<string,unknown>;record.status='Active Quote';await env.DB.prepare("UPDATE tenant_records SET data_json=?,updated_at=? WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(JSON.stringify(record),now,approvalWorkflow.quote_ref,tenantId,tenantId).run();}catch{/* Normalized quote status remains authoritative. */}}
         }
        await env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,'sales_lead',?,?,?,?,?)").bind(id('HYN-STG'),tenantId,tenantId,entityId,previousStage,stage,auth.user.user_id,now).run();
      }else if(entityType==='quote'){
        if(!hasHynovaPermission(role,'quotes.prepare'))return json({success:false,error:'Your role cannot move sales quotation stages.'},403);
        if(stage==='Quote issued'&&!hasHynovaPermission(role,'quotes.approve'))return json({success:false,error:'Management approval is required before a quotation can be issued.'},403);
        const allowed=['Qualification','Site survey','Costing','Quote approval','Quote issued','Follow-up','Won','Lost'];
        if(!allowed.includes(stage))return json({success:false,error:'Invalid sales stage.'},400);
         const row=await env.DB.prepare("SELECT q.status,q.quote_ref,q.user_id,q.purchaser_name,u.email AS customer_email FROM quotes q LEFT JOIN users u ON u.user_id=q.user_id WHERE q.quote_ref=? AND (q.tenant_id=? OR q.organization_id=?)").bind(entityId,tenantId,tenantId).first<{status:string;quote_ref:string;user_id:string;purchaser_name:string;customer_email:string|null}>();
        if(!row)return json({success:false,error:'Quotation not found.'},404);
         previousStage=String(row.status||'Qualification'); eventTitle='Quotation '+String(row.quote_ref||entityId);externalRecipientEmail=row.customer_email||null;externalRecipientName=row.purchaser_name||null;externalAudience='customer';
         let quoteStatus=stage;
         if(stage==='Quote issued'){
           const approvalWorkflow=await env.DB.prepare("SELECT workflow_id,status FROM project_workflows WHERE quote_ref=? AND organization_id=?").bind(entityId,tenantId).first<{workflow_id:string;status:string}>();
           if(!approvalWorkflow)return json({success:false,error:'This quotation is not linked to a project workflow and cannot be issued.'},409);
           if(!['QUOTE_DRAFT','QUOTE_APPROVED'].includes(approvalWorkflow.status))return json({success:false,error:'This project workflow has already progressed beyond quote approval.'},409);
           quoteStatus='Active Quote';
           await env.DB.batch([
             env.DB.prepare("UPDATE project_workflows SET status='QUOTE_APPROVED',management_approved_by=COALESCE(management_approved_by,?),management_approved_at=COALESCE(management_approved_at,?),updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('QUOTE_DRAFT','QUOTE_APPROVED')").bind(auth.user.user_id,now,now,approvalWorkflow.workflow_id,tenantId),
             env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) SELECT ?,?,'MANAGEMENT_APPROVED',?,?,? WHERE NOT EXISTS (SELECT 1 FROM project_workflow_events WHERE workflow_id=? AND event_type='MANAGEMENT_APPROVED')").bind(id('HYN-WFE'),approvalWorkflow.workflow_id,auth.user.user_id,JSON.stringify({quoteRef:entityId}),now,approvalWorkflow.workflow_id)
           ]);
         }
         await env.DB.batch([env.DB.prepare("UPDATE quotes SET status=? WHERE quote_ref=? AND (tenant_id=? OR organization_id=?)").bind(quoteStatus,entityId,tenantId,tenantId),env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,'quote',?,?,?, ?,?)").bind(id('HYN-STG'),tenantId,tenantId,entityId,row.status,stage,auth.user.user_id,now)]);
          const rawQuote=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(entityId,tenantId,tenantId).first<{data_json:string}>();
          if(rawQuote){try{const record=JSON.parse(rawQuote.data_json) as Record<string,unknown>;record.status=quoteStatus;await env.DB.prepare("UPDATE tenant_records SET data_json=?,updated_at=? WHERE collection='quotes' AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(JSON.stringify(record),now,entityId,tenantId,tenantId).run();}catch{/* Normalized quote status remains authoritative. */}}
      }else{
        if(!canManageProjects&&!hasHynovaPermission(role,'jobs.manage_dispatch'))return json({success:false,error:'Your role cannot move delivery jobs.'},403);
        const allowed=['Awaiting deposit','Procurement','Ready for dispatch','Scheduling','Installation','Testing','Handover','Completed','On hold'];
        if(!allowed.includes(stage))return json({success:false,error:'Invalid delivery stage.'},400);
         const row=await env.DB.prepare(`
           SELECT j.status,j.site_location,
             (SELECT u.email FROM orders o JOIN quotes q ON q.quote_ref=o.quote_ref JOIN users u ON u.user_id=q.user_id WHERE o.order_id=j.order_id LIMIT 1) AS customer_email,
             (SELECT q.purchaser_name FROM orders o JOIN quotes q ON q.quote_ref=o.quote_ref WHERE o.order_id=j.order_id LIMIT 1) AS customer_first_name,
             COALESCE((SELECT SUM(p.amount_kes) FROM orders o JOIN invoices i ON i.quote_ref=o.quote_ref JOIN payment_attempts p ON p.invoice_id=i.invoice_id AND p.status='success' WHERE o.order_id=j.order_id),0) AS deposit_paid_kes,
             COALESCE((SELECT i.deposit_amount_kes FROM orders o JOIN invoices i ON i.quote_ref=o.quote_ref WHERE o.order_id=j.order_id LIMIT 1),o.deposit_required_kes,0) AS deposit_required_kes
           FROM jobs j LEFT JOIN orders o ON o.order_id=j.order_id
           WHERE j.job_id=? AND (j.tenant_id=? OR j.organization_id=?)
         `).bind(entityId,tenantId,tenantId).first<{status:string;site_location:string;customer_email:string|null;customer_first_name:string|null;deposit_paid_kes:number;deposit_required_kes:number}>();
         if(!row)return json({success:false,error:'Delivery job not found.'},404);
         const depositRequired=Number(row.deposit_required_kes||0),depositPaid=Number(row.deposit_paid_kes||0);
         if(!canAdvanceDeliveryStage(stage,depositPaid,depositRequired))return json({success:false,error:'A verified 70% mobilisation deposit is required before this project can proceed to procurement or delivery.'},409);
         if(stage==='Completed')return json({success:false,error:'Use the project completion action after recording a signed handover.'},409);
         previousStage=String(row.status||'Awaiting deposit'); eventTitle=String(row.site_location||entityId); externalRecipientEmail=String(row.customer_email||'').trim()||null; externalRecipientName=String(row.customer_first_name||'').trim()||null; externalAudience='customer';
         await env.DB.batch([env.DB.prepare("UPDATE jobs SET status=? WHERE job_id=? AND (tenant_id=? OR organization_id=?)").bind(stage,entityId,tenantId,tenantId),env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(id('HYN-STG'),tenantId,tenantId,'job',entityId,row.status,stage,auth.user.user_id,now)]);
      }
      const eventId=id('HYN-EVT');
      const portalUrl=new URL('/',request.url).toString();
      await env.DB.prepare(`
        INSERT INTO workflow_event_outbox
          (event_id,tenant_id,organization_id,entity_type,entity_id,previous_stage,new_stage,actor_user_id,event_payload_json,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `).bind(eventId,tenantId,tenantId,entityType==='sales_lead'?'lead':entityType,entityId,previousStage,stage,auth.user.user_id,JSON.stringify({title:eventTitle,portalUrl,externalRecipientEmail,externalRecipientName,externalAudience}),now).run();
      await dispatchWorkflowStageEvent(env,{
        eventId,tenantId,organizationId:tenantId,
        entityType:(entityType==='sales_lead'?'lead':entityType) as 'lead'|'technician_application'|'quote'|'job',
        entityId,previousStage,newStage:stage,actorUserId:auth.user.user_id,
        portalUrl,title:eventTitle,createdAt:now,externalRecipientEmail,externalRecipientName,externalAudience
      });
      return json({success:true,entityType,entityId,stage,updatedAt:now,eventId});
    }

    if(path==='/api/staff/crm/projects'&&method==='GET'){
      if(!hasHynovaPermission(role,'projects.view')&&!hasHynovaPermission(role,'jobs.view_assigned'))return json({success:false,error:'Project delivery access is restricted.'},403);
      const jobs=await env.DB.prepare(`
        SELECT j.job_id,j.order_id,j.status,j.site_location,j.technician_id,j.created_at,
          o.quote_ref,o.amount_kes,o.payment_status,o.escrow_status,o.deposit_required_kes,o.deposit_confirmed_at,
          w.workflow_id,w.status AS workflow_status,q.purchaser_name,q.project_scope,u.email AS customer_email,
          i.invoice_id,i.deposit_amount_kes,
          COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id=i.invoice_id AND p.status='success'),0) AS paid_kes,
          CASE WHEN COALESCE(i.deposit_amount_kes,o.deposit_required_kes,0)>0 AND COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id=i.invoice_id AND p.status='success'),0)>=COALESCE(i.deposit_amount_kes,o.deposit_required_kes,0) THEN 1 ELSE 0 END AS deposit_verified
        FROM jobs j LEFT JOIN orders o ON o.order_id=j.order_id
        LEFT JOIN project_workflows w ON w.quote_ref=o.quote_ref AND w.organization_id=j.organization_id
        LEFT JOIN quotes q ON q.quote_ref=o.quote_ref LEFT JOIN users u ON u.user_id=q.user_id
        LEFT JOIN invoices i ON i.quote_ref=o.quote_ref
        WHERE (j.tenant_id=? OR j.organization_id=?)
          AND (? NOT IN ('DISPATCH','TECHNICIAN') OR j.technician_id=?)
        ORDER BY j.created_at DESC LIMIT 300
      `).bind(tenantId,tenantId,role,auth.user.user_id).all<Record<string,unknown>>();
      const canViewPayments=hasHynovaPermission(role,'payments.view'),canViewCustomers=hasHynovaPermission(role,'customers.view');
      const safeJobs=jobs.results.map(record=>{const row={...record};if(!canViewPayments)for(const key of ['amount_kes','payment_status','escrow_status','deposit_required_kes','deposit_amount_kes','paid_kes'])delete row[key];if(!canViewCustomers)for(const key of ['customer_email','purchaser_name'])delete row[key];return row;});
      return json({success:true,jobs:safeJobs});
    }
    const projectLifecycleMatch=path.match(/^\/api\/staff\/crm\/projects\/([^/]+)\/lifecycle$/);
    if(projectLifecycleMatch&&method==='GET'){
      if(!hasHynovaPermission(role,'projects.view')&&!hasHynovaPermission(role,'jobs.view_assigned'))return json({success:false,error:'Project lifecycle access is restricted.'},403);
      const jobId=decodeURIComponent(projectLifecycleMatch[1]);
      const job=await env.DB.prepare(`
        SELECT j.*,o.quote_ref,o.payment_status,o.escrow_status,o.deposit_required_kes,o.deposit_confirmed_at,
          i.invoice_id,i.deposit_amount_kes,i.amount_kes,
          COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id=i.invoice_id AND p.status='success'),0) AS paid_kes,
          CASE WHEN COALESCE(i.deposit_amount_kes,o.deposit_required_kes,0)>0 AND COALESCE((SELECT SUM(p.amount_kes) FROM payment_attempts p WHERE p.invoice_id=i.invoice_id AND p.status='success'),0)>=COALESCE(i.deposit_amount_kes,o.deposit_required_kes,0) THEN 1 ELSE 0 END AS deposit_verified
        FROM jobs j LEFT JOIN orders o ON o.order_id=j.order_id
        LEFT JOIN invoices i ON i.quote_ref=o.quote_ref
        WHERE j.job_id=? AND (j.tenant_id=? OR j.organization_id=?)
          AND (? NOT IN ('DISPATCH','TECHNICIAN') OR j.technician_id=?)
      `).bind(jobId,tenantId,tenantId,role,auth.user.user_id).first<Record<string,unknown>>();
      if(!job)return json({success:false,error:'Project delivery job not found.'},404);
      const [signoff,warranty,maintenance,events]=await Promise.all([
        env.DB.prepare("SELECT * FROM project_handover_signoffs WHERE organization_id=? AND job_id=?").bind(tenantId,jobId).first(),
        env.DB.prepare("SELECT * FROM project_warranties WHERE organization_id=? AND job_id=?").bind(tenantId,jobId).first(),
        env.DB.prepare("SELECT * FROM project_maintenance_schedules WHERE organization_id=? AND job_id=? ORDER BY scheduled_for").bind(tenantId,jobId).all(),
        env.DB.prepare("SELECT event_type,source_ref,payload_json,created_at FROM project_lifecycle_events WHERE organization_id=? AND job_id=? ORDER BY created_at DESC").bind(tenantId,jobId).all()
      ]);
      const safeJob={...job};
      if(!hasHynovaPermission(role,'payments.view'))for(const key of ['amount_kes','payment_status','escrow_status','deposit_required_kes','deposit_amount_kes','paid_kes'])delete safeJob[key];
      if(!hasHynovaPermission(role,'customers.view'))for(const key of ['customer_email','purchaser_name','user_id'])delete safeJob[key];
      return json({success:true,job:safeJob,signoff,warranty,maintenance:maintenance.results,events:events.results});
    }

    const projectHandoverMatch=path.match(/^\/api\/staff\/crm\/projects\/([^/]+)\/handover$/);
    if(projectHandoverMatch&&method==='POST'){
      if(!canManageProjects)return json({success:false,error:'Only authorised project operations staff can record handover sign-off.'},403);
      const jobId=decodeURIComponent(projectHandoverMatch[1]);
      const requestedStatus=String(body.status||'Ready');
      if(!['Ready','Signed'].includes(requestedStatus))return json({success:false,error:'Handover status must be Ready or Signed.'},400);
      const job=await env.DB.prepare("SELECT job_id,status FROM jobs WHERE job_id=? AND (tenant_id=? OR organization_id=?)").bind(jobId,tenantId,tenantId).first<{job_id:string;status:string}>();
      if(!job)return json({success:false,error:'Project delivery job not found.'},404);
      if(job.status==='Completed')return json({success:false,error:'A completed project handover cannot be changed.'},409);
       if(job.status!=='Handover')return json({success:false,error:'Move the verified project to Handover before recording sign-off.'},409);
      const existing=await env.DB.prepare("SELECT signoff_id,status,signoff_notes,evidence_url FROM project_handover_signoffs WHERE organization_id=? AND job_id=?").bind(tenantId,jobId).first<{signoff_id:string;status:string;signoff_notes:string|null;evidence_url:string|null}>();
      if(existing?.status==='Signed'&&requestedStatus==='Ready')return json({success:false,error:'A signed handover cannot be downgraded to Ready.'},409);
       if(requestedStatus==='Signed'&&existing?.status!=='Ready'&&existing?.status!=='Signed')return json({success:false,error:'Mark handover Ready and capture its evidence before signing it off.'},409);
       if(requestedStatus==='Signed'&&body.customerAcknowledged!==true)return json({success:false,error:'Confirm that the customer has acknowledged the handover before signing.'},400);
       if(requestedStatus==='Signed'&&!existing?.evidence_url&&!existing?.signoff_notes&&!String(body.evidenceUrl||'').trim()&&!String(body.notes||'').trim())return json({success:false,error:'Record handover evidence or notes before signing.'},409);
      const signoffId=existing?.signoff_id||createRecordId('HYN-SIGN');
      const evidenceUrl=typeof body.evidenceUrl==='string'?body.evidenceUrl.trim().slice(0,1000):'';
      if(evidenceUrl){try{const parsed=new URL(evidenceUrl);if(!['http:','https:'].includes(parsed.protocol))throw new Error();}catch{return json({success:false,error:'Handover evidence must be a valid HTTPS or HTTP URL.'},400);}}
      const notes=typeof body.notes==='string'?body.notes.trim().slice(0,2000):'';
      const acknowledged=body.customerAcknowledged===true?1:0;
      const signedAt=requestedStatus==='Signed'?now:null;
      await env.DB.prepare(`
        INSERT INTO project_handover_signoffs
          (signoff_id,organization_id,job_id,status,signoff_notes,evidence_url,customer_acknowledged,signed_by,signed_at,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(organization_id,job_id) DO UPDATE SET
          status=excluded.status,signoff_notes=excluded.signoff_notes,evidence_url=excluded.evidence_url,
          customer_acknowledged=excluded.customer_acknowledged,
          signed_by=CASE WHEN excluded.status='Signed' THEN excluded.signed_by ELSE project_handover_signoffs.signed_by END,
          signed_at=CASE WHEN excluded.status='Signed' THEN COALESCE(project_handover_signoffs.signed_at,excluded.signed_at) ELSE project_handover_signoffs.signed_at END,
          updated_at=excluded.updated_at
      `).bind(signoffId,tenantId,jobId,requestedStatus,notes||null,evidenceUrl||null,acknowledged,requestedStatus==='Signed'?auth.user.user_id:null,signedAt,now,now).run();
      if(requestedStatus==='Signed'){
        await env.DB.batch([
          env.DB.prepare("UPDATE jobs SET handover_signed_at=COALESCE(handover_signed_at,?) WHERE job_id=? AND organization_id=?").bind(now,jobId,tenantId),
          env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'HANDOVER_SIGNED',?,?,?)").bind(createRecordId('HYN-LCE'),tenantId,jobId,jobId,JSON.stringify({signoffId,actorUserId:auth.user.user_id,evidenceUrl:evidenceUrl||null,customerAcknowledged:Boolean(acknowledged)}),now)
        ]);
      }else{
        await env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'HANDOVER_READY',?,?,?)").bind(createRecordId('HYN-LCE'),tenantId,jobId,jobId,JSON.stringify({signoffId,actorUserId:auth.user.user_id,evidenceUrl:evidenceUrl||null}),now).run();
      }
       const workflow=await env.DB.prepare("SELECT w.workflow_id FROM project_workflows w JOIN orders o ON o.quote_ref=w.quote_ref JOIN jobs j ON j.order_id=o.order_id WHERE j.job_id=? AND w.organization_id=?").bind(jobId,tenantId).first<{workflow_id:string}>();
       if(workflow){
         if(requestedStatus==='Ready')await env.DB.prepare("UPDATE project_workflows SET status='AWAITING_CUSTOMER_CONFIRMATION',updated_at=? WHERE workflow_id=? AND organization_id=? AND status IN ('IN_PROGRESS','AWAITING_CUSTOMER_CONFIRMATION')").bind(now,workflow.workflow_id,tenantId).run();
         const eventType=requestedStatus==='Signed'?'HANDOVER_SIGNED':'HANDOVER_READY';
         const priorEvent=await env.DB.prepare("SELECT event_id FROM project_workflow_events WHERE workflow_id=? AND event_type=? LIMIT 1").bind(workflow.workflow_id,eventType).first<{event_id:string}>();
         if(!priorEvent)await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,?,?,?,?)")
           .bind(createRecordId('HYN-WFE'),workflow.workflow_id,eventType,auth.user.user_id,JSON.stringify({jobId,signoffId,evidenceUrl:evidenceUrl||null,customerAcknowledged:Boolean(acknowledged)}),now).run();
       }
      const signoff=await env.DB.prepare("SELECT * FROM project_handover_signoffs WHERE organization_id=? AND job_id=?").bind(tenantId,jobId).first();
      return json({success:true,signoff});
    }

    const projectCompleteMatch=path.match(/^\/api\/staff\/crm\/projects\/([^/]+)\/complete$/);
    if(projectCompleteMatch&&method==='POST'){
      if(!canManageProjects)return json({success:false,error:'Only authorised project operations staff can complete a project.'},403);
      const jobId=decodeURIComponent(projectCompleteMatch[1]);
      const job=await env.DB.prepare("SELECT j.job_id,j.status,j.site_location,q.purchaser_name,u.email AS customer_email,o.quote_ref FROM jobs j LEFT JOIN orders o ON o.order_id=j.order_id LEFT JOIN quotes q ON q.quote_ref=o.quote_ref LEFT JOIN users u ON u.user_id=q.user_id WHERE j.job_id=? AND (j.tenant_id=? OR j.organization_id=?)").bind(jobId,tenantId,tenantId).first<{job_id:string;status:string;site_location:string|null;purchaser_name:string|null;customer_email:string|null;quote_ref:string|null}>();
      if(!job)return json({success:false,error:'Project delivery job not found.'},404);
      const signoff=await env.DB.prepare("SELECT signoff_id,status,signoff_notes FROM project_handover_signoffs WHERE organization_id=? AND job_id=?").bind(tenantId,jobId).first<{signoff_id:string;status:string;signoff_notes:string|null}>();
      if(!signoff||!canCompleteDeliveryProject(job.status,signoff.status))return json({success:false,error:'The project must be at Handover with a recorded signed handover before completion.'},409);
      if(job.status!=='Completed'){
        await env.DB.batch([
          env.DB.prepare("UPDATE jobs SET status='Completed',completed_at=COALESCE(completed_at,?) WHERE job_id=? AND organization_id=?").bind(now,jobId,tenantId),
          env.DB.prepare("UPDATE project_workflows SET status='COMPLETED',completion_notes=COALESCE(?,completion_notes),updated_at=? WHERE quote_ref=(SELECT o.quote_ref FROM orders o JOIN jobs j ON j.order_id=o.order_id WHERE j.job_id=?) AND organization_id=? AND status IN ('CUSTOMER_ACCEPTED','IN_PROGRESS','AWAITING_CUSTOMER_CONFIRMATION')").bind(signoff.signoff_notes||null,now,jobId,tenantId),
          env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,'job',?,'Handover','Completed',?,?)").bind(createRecordId('HYN-STG'),tenantId,tenantId,jobId,auth.user.user_id,now),
          env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'PROJECT_COMPLETED',?,?,?)").bind(createRecordId('HYN-LCE'),tenantId,jobId,jobId,JSON.stringify({signoffId:signoff.signoff_id,actorUserId:auth.user.user_id}),now)
        ]);
        const eventId=createRecordId('HYN-EVT'),portalUrl='https://hynovaenterprises.com/';
        const eventPayload={title:job.site_location||('HYNOVA project '+jobId),portalUrl,externalRecipientEmail:job.customer_email,externalRecipientName:job.purchaser_name,externalAudience:'customer'};
        await env.DB.prepare("INSERT INTO workflow_event_outbox (event_id,tenant_id,organization_id,entity_type,entity_id,previous_stage,new_stage,actor_user_id,event_payload_json,created_at) VALUES (?,?,?,'job',?,'Handover','Completed',?,?,?)")
          .bind(eventId,tenantId,tenantId,jobId,auth.user.user_id,JSON.stringify(eventPayload),now).run();
        await dispatchWorkflowStageEvent(env,{eventId,tenantId,organizationId:tenantId,entityType:'job',entityId:jobId,previousStage:'Handover',newStage:'Completed',actorUserId:auth.user.user_id,portalUrl,title:String(eventPayload.title),createdAt:now,externalRecipientEmail:job.customer_email,externalRecipientName:job.purchaser_name,externalAudience:'customer'});
         if(job.quote_ref){
           const workflow=await env.DB.prepare("SELECT workflow_id FROM project_workflows WHERE quote_ref=? AND organization_id=?").bind(job.quote_ref,tenantId).first<{workflow_id:string}>();
           if(workflow){
             const priorEvent=await env.DB.prepare("SELECT event_id FROM project_workflow_events WHERE workflow_id=? AND event_type='PROJECT_COMPLETED' LIMIT 1").bind(workflow.workflow_id).first<{event_id:string}>();
             if(!priorEvent)await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,'PROJECT_COMPLETED',?,?,?)")
               .bind(createRecordId('HYN-WFE'),workflow.workflow_id,auth.user.user_id,JSON.stringify({jobId,signoffId:signoff.signoff_id}),now).run();
           }
         }
      }
      const warrantyProvider=typeof body.warrantyProvider==='string'?body.warrantyProvider.trim().slice(0,180):'';
      const coverageSummary=typeof body.coverageSummary==='string'?body.coverageSummary.trim().slice(0,1000):'';
      const warrantyMonths=Number.isInteger(Number(body.warrantyMonths))?Math.max(1,Math.min(60,Number(body.warrantyMonths))):12;
      let warranty=null;
      if(warrantyProvider&&coverageSummary){
        const warrantyId=createRecordId('HYN-WAR');
        const startsAt=now,endsAt=warrantyEndDate(now,warrantyMonths);
        await env.DB.prepare(`
          INSERT OR IGNORE INTO project_warranties
            (warranty_id,organization_id,job_id,warranty_provider,warranty_reference,coverage_summary,terms,status,starts_at,ends_at,created_by,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,'Active',?,?,?, ?,?)
        `).bind(warrantyId,tenantId,jobId,warrantyProvider,typeof body.warrantyReference==='string'?body.warrantyReference.trim().slice(0,120)||null:null,coverageSummary,typeof body.warrantyTerms==='string'?body.warrantyTerms.trim().slice(0,2000)||null:null,startsAt,endsAt,auth.user.user_id,now,now).run();
        warranty=await env.DB.prepare("SELECT * FROM project_warranties WHERE organization_id=? AND job_id=?").bind(tenantId,jobId).first();
        if(warranty)await env.DB.prepare("UPDATE jobs SET warranty_start_at=?,warranty_end_at=? WHERE job_id=? AND organization_id=?")
          .bind((warranty as Record<string,unknown>).starts_at,(warranty as Record<string,unknown>).ends_at,jobId,tenantId).run();
        await env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'WARRANTY_STARTED',?,?,?)").bind(createRecordId('HYN-LCE'),tenantId,jobId,String((warranty as Record<string,unknown>|null)?.warranty_id||warrantyId),JSON.stringify({provider:warrantyProvider,coverageSummary,startsAt,endsAt}),now).run();
      }
      let maintenance=null;
      const nextMaintenance=typeof body.nextMaintenanceDate==='string'?new Date(body.nextMaintenanceDate):null;
      if(nextMaintenance&&!Number.isNaN(nextMaintenance.getTime())&&nextMaintenance.getTime()>Date.now()){
        const scheduledFor=nextMaintenance.toISOString(),maintenanceId=createRecordId('HYN-MNT');
        await env.DB.prepare("INSERT OR IGNORE INTO project_maintenance_schedules (maintenance_id,organization_id,job_id,scheduled_for,service_type,status,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'Scheduled',?,?,?,?)")
          .bind(maintenanceId,tenantId,jobId,scheduledFor,typeof body.maintenanceServiceType==='string'?body.maintenanceServiceType.trim().slice(0,160)||'Preventive maintenance':'Preventive maintenance',typeof body.maintenanceNotes==='string'?body.maintenanceNotes.trim().slice(0,1000)||null:null,auth.user.user_id,now,now).run();
        maintenance=await env.DB.prepare("SELECT * FROM project_maintenance_schedules WHERE organization_id=? AND job_id=? AND scheduled_for=?").bind(tenantId,jobId,scheduledFor).first();
        if(maintenance)await env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'MAINTENANCE_DUE',?,?,?)").bind(createRecordId('HYN-LCE'),tenantId,jobId,String((maintenance as Record<string,unknown>).maintenance_id),JSON.stringify({scheduledFor,serviceType:(maintenance as Record<string,unknown>).service_type}),now).run();
      }
      const completedJob=await env.DB.prepare("SELECT * FROM jobs WHERE job_id=? AND organization_id=?").bind(jobId,tenantId).first();
      return json({success:true,job:completedJob,warranty,maintenance,warrantyNotice:warranty?'Warranty details recorded against the named provider.':'No warranty was issued or assumed; record the contractor/supplier warranty separately if one applies.'});
    }

    const projectMaintenanceMatch=path.match(/^\/api\/staff\/crm\/projects\/([^/]+)\/maintenance$/);
    if(projectMaintenanceMatch&&method==='POST'){
      if(!canManageProjects)return json({success:false,error:'Only authorised project operations staff can schedule maintenance.'},403);
      const jobId=decodeURIComponent(projectMaintenanceMatch[1]);
      const job=await env.DB.prepare("SELECT job_id,status FROM jobs WHERE job_id=? AND (tenant_id=? OR organization_id=?)").bind(jobId,tenantId,tenantId).first<{job_id:string;status:string}>();
      if(!job)return json({success:false,error:'Project delivery job not found.'},404);
      if(!['Handover','Completed'].includes(job.status))return json({success:false,error:'Maintenance can be scheduled after the project reaches handover.'},409);
      const dateValue=typeof body.scheduledFor==='string'?new Date(body.scheduledFor):null;
      if(!dateValue||Number.isNaN(dateValue.getTime())||dateValue.getTime()<Date.now())return json({success:false,error:'A valid future maintenance date is required.'},400);
      const scheduledFor=dateValue.toISOString(),maintenanceId=createRecordId('HYN-MNT');
      await env.DB.prepare("INSERT OR IGNORE INTO project_maintenance_schedules (maintenance_id,organization_id,job_id,scheduled_for,service_type,status,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'Scheduled',?,?,?,?)")
        .bind(maintenanceId,tenantId,jobId,scheduledFor,typeof body.serviceType==='string'?body.serviceType.trim().slice(0,160)||'Preventive maintenance':'Preventive maintenance',typeof body.notes==='string'?body.notes.trim().slice(0,1000)||null:null,auth.user.user_id,now,now).run();
      const record=await env.DB.prepare("SELECT * FROM project_maintenance_schedules WHERE organization_id=? AND job_id=? AND scheduled_for=?").bind(tenantId,jobId,scheduledFor).first();
      if(!record)return json({success:false,error:'A maintenance visit already exists for that date.'},409);
      await env.DB.prepare("INSERT OR IGNORE INTO project_lifecycle_events (lifecycle_event_id,organization_id,job_id,event_type,source_ref,payload_json,created_at) VALUES (?,?,?,'MAINTENANCE_DUE',?,?,?)").bind(createRecordId('HYN-LCE'),tenantId,jobId,String((record as Record<string,unknown>).maintenance_id),JSON.stringify({scheduledFor,serviceType:(record as Record<string,unknown>).service_type}),now).run();
      return json({success:true,maintenance:record},201);
    }

    const maintenanceUpdateMatch=path.match(/^\/api\/staff\/crm\/maintenance\/([^/]+)$/);
    if(maintenanceUpdateMatch&&method==='PATCH'){
      if(!canManageProjects)return json({success:false,error:'Only authorised project operations staff can update maintenance records.'},403);
      const maintenanceId=decodeURIComponent(maintenanceUpdateMatch[1]);
      const current=await env.DB.prepare("SELECT * FROM project_maintenance_schedules WHERE maintenance_id=? AND organization_id=?").bind(maintenanceId,tenantId).first<Record<string,unknown>>();
      if(!current)return json({success:false,error:'Maintenance schedule not found.'},404);
      const status=['Completed','Cancelled','Overdue','Scheduled'].includes(String(body.status))?String(body.status):String(current.status);
      const notes=typeof body.notes==='string'?body.notes.trim().slice(0,1000):String(current.notes||'');
      await env.DB.prepare("UPDATE project_maintenance_schedules SET status=?,notes=?,completed_at=CASE WHEN ?='Completed' THEN COALESCE(completed_at,?) ELSE completed_at END,updated_at=? WHERE maintenance_id=? AND organization_id=?")
        .bind(status,notes||null,status,now,now,maintenanceId,tenantId).run();
      const record=await env.DB.prepare("SELECT * FROM project_maintenance_schedules WHERE maintenance_id=? AND organization_id=?").bind(maintenanceId,tenantId).first();
      return json({success:true,maintenance:record});
    }

    const genericRecordStageMatch=path.match(/^\/api\/staff\/crm\/records\/(jobs|siteSurveys|maintenance|warranties|signoffs)\/([^/]+)\/stage$/);
    if(genericRecordStageMatch&&method==='PATCH'){
      if(!canManageProjects&&!hasHynovaPermission(role,'jobs.manage_dispatch'))return json({success:false,error:'Your role cannot move delivery work.'},403);
      const collection=genericRecordStageMatch[1],recordId=decodeURIComponent(genericRecordStageMatch[2]),stage=typeof body.stage==='string'?body.stage.trim():'';
      if(!stage||stage.length>80)return json({success:false,error:'A valid stage is required.'},400);
      const row=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection=? AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(collection,recordId,tenantId,tenantId).first<{data_json:string}>();
      if(!row)return json({success:false,error:'Delivery record not found in this workspace.'},404);
      let record:Record<string,unknown>;try{record=JSON.parse(row.data_json) as Record<string,unknown>;}catch{return json({success:false,error:'Delivery record data is invalid.'},409);}
      const statusKey=['surveyStatus','lifecycleStatus','jobStatus','status','stage'].find(key=>Object.prototype.hasOwnProperty.call(record,key))||'status';
      const previous=String(record[statusKey]||'Unassigned');record[statusKey]=stage;
      await env.DB.batch([
        env.DB.prepare("UPDATE tenant_records SET data_json=?,updated_at=? WHERE collection=? AND record_id=? AND (tenant_id=? OR organization_id=?)").bind(JSON.stringify(record),now,collection,recordId,tenantId,tenantId),
        env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(id('HYN-STG'),tenantId,tenantId,collection,recordId,previous,stage,auth.user.user_id,now)
      ]);
      return json({success:true,collection,recordId,stage,updatedAt:now});
    }

    const contactDetailMatch=path.match(/^\/api\/staff\/crm\/contacts\/([^/]+)$/);
    if(contactDetailMatch&&method==='GET'){
      if(!canViewCustomers)return json({success:false,error:'Contact access is restricted.'},403);
      const contactId=decodeURIComponent(contactDetailMatch[1]);
      const contact=await env.DB.prepare("SELECT c.*,co.name AS company_name,co.industry AS company_industry FROM crm_contacts c LEFT JOIN crm_companies co ON co.company_id=c.company_id AND co.organization_id=c.organization_id WHERE c.contact_id=? AND c.organization_id=?").bind(contactId,tenantId).first<Record<string,unknown>>();
      if(!contact)return json({success:false,error:'Contact not found.'},404);
      // Backfill associations for legacy website enquiries and technician applications using verified exact email/phone matches.
      const contactEmail=String(contact.email||'').trim().toLowerCase();
      const contactPhone=String(contact.phone||'').trim();
      if(hasHynovaPermission(role,'enquiries.view')&&(contactEmail||contactPhone)){
        const matchingLeads=await env.DB.prepare("SELECT lead_ref FROM lead_enquiries WHERE (organization_id=? OR (organization_id IS NULL AND ?='hynova-platform')) AND ((?<>'' AND lower(trim(COALESCE(customer_email,'')))=?) OR (?<>'' AND trim(COALESCE(customer_phone,''))=?))").bind(tenantId,tenantId,contactEmail,contactEmail,contactPhone,contactPhone).all<{lead_ref:string}>();
        if(matchingLeads.results.length) await env.DB.batch(matchingLeads.results.map(row=>env.DB.prepare("INSERT OR IGNORE INTO crm_contact_enquiries (organization_id,contact_id,lead_ref,created_at) VALUES (?,?,?,?)").bind(tenantId,contactId,row.lead_ref,now)));
      }
      if(tenantId==='hynova-platform'&&hasHynovaPermission(role,'technicians.view')&&(contactEmail||contactPhone)){
        const matchingApplications=await env.DB.prepare("SELECT application_ref,application_json FROM technician_applications WHERE (?<>'' AND lower(trim(COALESCE(email,'')))=?) OR (?<>'' AND trim(COALESCE(phone,''))=?)").bind(contactEmail,contactEmail,contactPhone,contactPhone).all<{application_ref:string;application_json:string}>();
        if(matchingApplications.results.length) await env.DB.batch(matchingApplications.results.map(row=>{let app:Record<string,unknown>={};try{app=JSON.parse(String(row.application_json||'{}')) as Record<string,unknown>;}catch{}const applicantType=app.applicantType==='COMPANY'?'COMPANY':'INDIVIDUAL';return env.DB.prepare("INSERT OR IGNORE INTO crm_contact_technician_applications (organization_id,contact_id,application_ref,applicant_type,created_at) VALUES (?,?,?,?,?)").bind(tenantId,contactId,row.application_ref,applicantType,now);}));
      }
      const [enquiries,applications,conversations,tasks,activities,projects,quotations]=await Promise.all([
        env.DB.prepare("SELECT l.lead_ref,e.customer_name,e.customer_email,e.customer_phone,e.customer_request,e.requested_service,e.follow_up_status,e.source,e.county,e.town,e.created_at FROM crm_contact_enquiries l JOIN lead_enquiries e ON e.lead_ref=l.lead_ref WHERE l.organization_id=? AND l.contact_id=? ORDER BY e.created_at DESC").bind(tenantId,contactId).all(),
        tenantId==='hynova-platform'&&hasHynovaPermission(role,'technicians.view')?env.DB.prepare("SELECT a.application_ref,l.applicant_type,a.full_name,a.email,a.phone,a.county,a.town,a.specialties_json,a.application_json,a.status,a.created_at FROM crm_contact_technician_applications l JOIN technician_applications a ON a.application_ref=l.application_ref WHERE l.organization_id=? AND l.contact_id=? ORDER BY a.created_at DESC").bind(tenantId,contactId).all():Promise.resolve({results:[]}),
        env.DB.prepare("SELECT conversation_id,channel,subject,status,last_message_at,updated_at FROM crm_conversations WHERE organization_id=? AND contact_id=? ORDER BY COALESCE(last_message_at,updated_at) DESC").bind(tenantId,contactId).all(),
        env.DB.prepare("SELECT task_id,title,status,priority,due_at,assigned_to_user_id FROM crm_tasks WHERE organization_id=? AND related_contact_id=? ORDER BY due_at").bind(tenantId,contactId).all(),
        env.DB.prepare("SELECT activity_id,activity_type,summary,details,actor_user_id,created_at FROM crm_activities WHERE organization_id=? AND entity_type='contact' AND entity_id=? ORDER BY created_at DESC LIMIT 100").bind(tenantId,contactId).all(),
         env.DB.prepare("SELECT workflow_id,lead_ref,quote_ref,requested_service,status,created_at,updated_at FROM project_workflows WHERE organization_id=? AND lead_ref IN (SELECT lead_ref FROM crm_contact_enquiries WHERE organization_id=? AND contact_id=?) ORDER BY created_at DESC").bind(tenantId,tenantId,contactId).all().catch(()=>({results:[]})),
         env.DB.prepare("SELECT q.quote_ref,q.project_scope,q.status,q.grand_total_kes,q.created_at FROM quotes q JOIN project_workflows w ON w.quote_ref=q.quote_ref WHERE (q.tenant_id=? OR q.organization_id=?) AND w.organization_id=? AND w.lead_ref IN (SELECT lead_ref FROM crm_contact_enquiries WHERE organization_id=? AND contact_id=?) ORDER BY q.created_at DESC").bind(tenantId,tenantId,tenantId,tenantId,contactId).all().catch(()=>({results:[]}))
      ]);
      const safeContact={...contact,email:role==='EXECUTIVE'||role==='FOUNDER'?'':contact.email,phone:role==='EXECUTIVE'||role==='FOUNDER'?'':contact.phone};
      return json({success:true,contact:safeContact,enquiries:enquiries.results,applications:applications.results,conversations:conversations.results,tasks:tasks.results,activities:activities.results,projects:projects.results,quotations:quotations.results});
    }
    if (path === '/api/staff/crm/contacts' && method === 'GET') {
      if (!canViewCustomers) return json({success:false,error:'Customer access is restricted.'},403);
      const [records,crmRows] = await Promise.all([
        env.DB.prepare("SELECT r.record_id, r.data_json, r.created_at, r.updated_at, c.contact_id AS crm_contact_id FROM tenant_records r LEFT JOIN crm_contacts c ON c.customer_record_id=r.record_id AND c.organization_id=? WHERE r.collection='customers' AND (r.tenant_id=? OR r.organization_id=?) ORDER BY r.updated_at DESC LIMIT 500").bind(tenantId,tenantId,tenantId).all<{record_id:string;data_json:string;created_at:string;updated_at:string;crm_contact_id:string|null}>(),
        env.DB.prepare("SELECT contact_id,customer_record_id,first_name,last_name,email,phone,lifecycle_stage,source,custom_fields_json,created_at,updated_at FROM crm_contacts WHERE organization_id=? ORDER BY updated_at DESC LIMIT 500").bind(tenantId).all<Record<string,unknown>>()
      ]);
      if(hasHynovaPermission(role,'enquiries.view')){
        const leads=await env.DB.prepare("SELECT lead_ref,customer_name,customer_email,customer_phone,follow_up_status,source,created_at FROM lead_enquiries WHERE organization_id=? OR (organization_id IS NULL AND ?='hynova-platform') ORDER BY created_at DESC LIMIT 500").bind(tenantId,tenantId).all<Record<string,unknown>>();
        for(const lead of leads.results){
          const email=String(lead.customer_email||'').trim().toLowerCase(),phone=String(lead.customer_phone||'').trim(),name=String(lead.customer_name||'Customer').trim();
          let contact=await env.DB.prepare("SELECT contact_id FROM crm_contacts WHERE organization_id=? AND ((?<>'' AND lower(trim(email))=?) OR (?<>'' AND phone=?)) LIMIT 1").bind(tenantId,email,email,phone,phone).first<{contact_id:string}>();
          if(!contact){
            const legacy=await env.DB.prepare("SELECT record_id FROM tenant_records WHERE collection='customers' AND (tenant_id=? OR organization_id=?) AND ((?<>'' AND lower(trim(COALESCE(json_extract(data_json,'$.purchaserEmail'),'')))=?) OR (?<>'' AND COALESCE(json_extract(data_json,'$.purchaserPhone'),'')=?)) LIMIT 1").bind(tenantId,tenantId,email,email,phone,phone).first<{record_id:string}>();
            const parts=name.split(/\s+/),contactId=id('HYN-CON');
            await env.DB.prepare("INSERT INTO crm_contacts (contact_id,tenant_id,organization_id,customer_record_id,first_name,last_name,email,phone,lifecycle_stage,source,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?, 'Lead',?,?,?,?)").bind(contactId,tenantId,tenantId,legacy?.record_id||null,parts.shift()||'Customer',parts.join(' '),email||null,phone||null,String(lead.source||'Website enquiry'),auth.user.user_id,String(lead.created_at||now),now).run();
            contact={contact_id:contactId};
          }
          await env.DB.prepare("INSERT OR IGNORE INTO crm_contact_enquiries (organization_id,contact_id,lead_ref,created_at) VALUES (?,?,?,?)").bind(tenantId,contact.contact_id,String(lead.lead_ref),now).run();
        }
      }
      const contacts = records.results.map((row) => {
        let data:Record<string,unknown> = {}; try { data = JSON.parse(row.data_json) as Record<string,unknown>; } catch {}
        return {contactId:row.crm_contact_id||row.record_id,crmContactId:row.crm_contact_id||'',customerRecordId:row.record_id,firstName:String(data.purchaserName||data.customerName||data.name||'Customer'),lastName:'',email:role==='EXECUTIVE'||role==='FOUNDER'?'':String(data.purchaserEmail||data.email||''),phone:role==='EXECUTIVE'||role==='FOUNDER'?'':String(data.purchaserPhone||data.phone||''),lifecycleStage:String(data.lifecycleStatus||'Customer'),source:String(data.source||'HYNOVA'),location:String(data.installationLocation||''),createdAt:row.created_at,updatedAt:row.updated_at};
      });
      const legacyKeys=new Set(contacts.flatMap(c=>[String(c.email||'').toLowerCase(),String(c.phone||'')]).filter(Boolean));
      for(const row of crmRows.results){
        const email=String(row.email||''),phone=String(row.phone||'');
        if(row.customer_record_id||(email&&legacyKeys.has(email.toLowerCase()))||(phone&&legacyKeys.has(phone)))continue;
        contacts.push({contactId:String(row.contact_id),crmContactId:String(row.contact_id),customerRecordId:String(row.customer_record_id||''),firstName:String(row.first_name||''),lastName:String(row.last_name||''),email:role==='EXECUTIVE'||role==='FOUNDER'?'':email,phone:role==='EXECUTIVE'||role==='FOUNDER'?'':phone,lifecycleStage:String(row.lifecycle_stage||'Lead'),source:String(row.source||''),location:'',createdAt:String(row.created_at||''),updatedAt:String(row.updated_at||'')});
      }
      if(hasHynovaPermission(role,'enquiries.view')){
        const linked=await env.DB.prepare("SELECT DISTINCT c.contact_id,c.first_name,c.last_name,c.email,c.phone,c.lifecycle_stage,c.source,c.created_at,c.updated_at FROM crm_contacts c JOIN crm_contact_enquiries l ON l.contact_id=c.contact_id AND l.organization_id=c.organization_id WHERE c.organization_id=? ORDER BY c.updated_at DESC LIMIT 500").bind(tenantId).all<Record<string,unknown>>();
        const seen=new Set(contacts.map(x=>String(x.crmContactId||x.contactId)));
        for(const row of linked.results){if(seen.has(String(row.contact_id)))continue;contacts.push({contactId:String(row.contact_id),crmContactId:String(row.contact_id),customerRecordId:'',firstName:String(row.first_name||''),lastName:String(row.last_name||''),email:role==='EXECUTIVE'||role==='FOUNDER'?'':String(row.email||''),phone:role==='EXECUTIVE'||role==='FOUNDER'?'':String(row.phone||''),lifecycleStage:String(row.lifecycle_stage||'Lead'),source:String(row.source||''),location:'',createdAt:String(row.created_at||''),updatedAt:String(row.updated_at||'')});}
      }
      return json({success:true,contacts,count:contacts.length});
    }
    if (path === '/api/staff/crm/contacts' && method === 'POST') {
      if (!canManageCustomers) return json({success:false,error:'Your role cannot create contacts.'},403);
      const firstName=typeof body.firstName==='string'?body.firstName.trim().slice(0,100):'';
      const lastName=typeof body.lastName==='string'?body.lastName.trim().slice(0,100):'';
      const email=typeof body.email==='string'?body.email.trim().toLowerCase().slice(0,200):'';
      const phone=typeof body.phone==='string'?body.phone.trim().slice(0,40):'';
      const companyId=typeof body.companyId==='string'?body.companyId:'';
      if(companyId){const company=await env.DB.prepare("SELECT company_id FROM crm_companies WHERE company_id=? AND organization_id=?").bind(companyId,tenantId).first();if(!company)return json({success:false,error:'Company not found in this workspace.'},404);}
      if (!firstName || (!email && !phone)) return json({success:false,error:'A contact name and either email or phone are required.'},400);
      const duplicate=await env.DB.prepare("SELECT contact_id, first_name, last_name, email, phone FROM crm_contacts WHERE organization_id=? AND ((?<>'' AND lower(email)=?) OR (?<>'' AND phone=?)) LIMIT 1").bind(tenantId,email,email,phone,phone).first();
      if (duplicate) return json({success:false,error:'A contact with this email or phone already exists.',duplicate},409);
      const legacyDuplicate=await env.DB.prepare("SELECT record_id, json_extract(data_json,'$.purchaserName') AS name, json_extract(data_json,'$.purchaserEmail') AS email, json_extract(data_json,'$.purchaserPhone') AS phone FROM tenant_records WHERE collection='customers' AND (tenant_id=? OR organization_id=?) AND ((?<>'' AND lower(COALESCE(json_extract(data_json,'$.purchaserEmail'),''))=?) OR (?<>'' AND COALESCE(json_extract(data_json,'$.purchaserPhone'),'')=?)) LIMIT 1").bind(tenantId,tenantId,email,email,phone,phone).first();
      if(legacyDuplicate)return json({success:false,error:'This person already exists in Customer Records. Open the existing customer profile instead of creating a duplicate.',duplicate:legacyDuplicate},409);
      const contactId=id('HYN-CON'),customerRecordId=id('HYN-CUS');
      const customer={customerId:customerRecordId,purchaserName:[firstName,lastName].filter(Boolean).join(' '),purchaserPhone:phone,purchaserEmail:email,installationRecipient:[firstName,lastName].filter(Boolean).join(' '),installationLocation:'',source:typeof body.source==='string'?body.source.slice(0,100):'Staff entry',createdDate:now.slice(0,10),lifecycleStatus:'Prospect'};
      await env.DB.batch([
        env.DB.prepare("INSERT INTO tenant_records (tenant_id,organization_id,collection,record_id,data_json,created_at,updated_at) VALUES (?,?, 'customers',?,?,?,?)").bind(tenantId,tenantId,customerRecordId,JSON.stringify(customer),now,now),
        env.DB.prepare("INSERT INTO crm_contacts (contact_id,tenant_id,organization_id,customer_record_id,company_id,first_name,last_name,email,phone,lifecycle_stage,source,owner_user_id,custom_fields_json,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,'Lead',?,?, '{}',?,?,?)").bind(contactId,tenantId,tenantId,customerRecordId,companyId||null,firstName,lastName||null,email||null,phone||null,typeof body.source==='string'?body.source.slice(0,100):'Staff entry',auth.user.user_id,auth.user.user_id,now,now),
        env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,actor_user_id,created_at) VALUES (?,?,?,'contact',?,'CONTACT_CREATED','Contact created',?,?)").bind(id('HYN-ACT'),tenantId,tenantId,customerRecordId,auth.user.user_id,now)
      ]);
      return json({success:true,contact:{contactId,crmContactId:contactId,customerRecordId,firstName,lastName,email,phone,lifecycleStage:'Lead',createdAt:now}},201);
    }
    if (path === '/api/staff/crm/tasks' && method === 'GET') {
      if (!hasHynovaPermission(role,'projects.view') && !hasHynovaPermission(role,'enquiries.view') && !hasHynovaPermission(role,'jobs.view_assigned')) return json({success:false,error:'Task access is restricted.'},403);
      const status=url.searchParams.get('status');
      const rows=await env.DB.prepare("SELECT t.*,u.display_name AS assignee_name,u.email AS assignee_email,json_extract(r.data_json,'$.purchaserName') AS customer_name FROM crm_tasks t LEFT JOIN users u ON u.user_id=t.assigned_to_user_id LEFT JOIN tenant_records r ON r.record_id=t.related_customer_id AND r.collection='customers' AND (r.tenant_id=t.tenant_id OR r.organization_id=t.organization_id) WHERE t.organization_id=? AND (? IS NULL OR t.status=?) AND (?=1 OR t.assigned_to_user_id=?) ORDER BY CASE t.priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Normal' THEN 2 ELSE 3 END, t.due_at IS NULL, t.due_at LIMIT 300").bind(tenantId,status,status,(['OWNER','ADMIN','OPERATIONS'].includes(role)?1:0),auth.user.user_id).all();
      return json({success:true,tasks:rows.results,count:rows.results.length});
    }
    if (path === '/api/staff/crm/tasks' && method === 'POST') {
      if (!canManageProjects && !hasHynovaPermission(role,'enquiries.manage') && !hasHynovaPermission(role,'jobs.manage_dispatch')) return json({success:false,error:'Your role cannot create tasks.'},403);
      const title=typeof body.title==='string'?body.title.trim().slice(0,200):'';
      const description=typeof body.description==='string'?body.description.trim().slice(0,5000):'';
      const priority=['Low','Normal','High','Urgent'].includes(String(body.priority))?String(body.priority):'Normal';
      const dueAt=typeof body.dueAt==='string'&&Number.isFinite(Date.parse(body.dueAt))?new Date(body.dueAt).toISOString():null;
      const startAt=typeof body.startAt==='string'&&Number.isFinite(Date.parse(body.startAt))?new Date(body.startAt).toISOString():null;
      const blockers=typeof body.blockers==='string'?body.blockers.trim().slice(0,2000):'';
      const completionEvidenceUrl=typeof body.completionEvidenceUrl==='string'&&/^https:\/\//i.test(body.completionEvidenceUrl)?body.completionEvidenceUrl:null;
      const assignee=typeof body.assignedToUserId==='string'?body.assignedToUserId:'';
      if (!title) return json({success:false,error:'Task title is required.'},400);
      const relatedCustomerId=typeof body.relatedCustomerId==='string'?body.relatedCustomerId:'';
      if(relatedCustomerId){const customer=await env.DB.prepare("SELECT record_id FROM tenant_records WHERE record_id=? AND collection='customers' AND (tenant_id=? OR organization_id=?)").bind(relatedCustomerId,tenantId,tenantId).first();if(!customer)return json({success:false,error:'Linked customer does not exist in this workspace.'},400);}
      if (assignee) { const member=await env.DB.prepare("SELECT user_id FROM tenant_memberships WHERE user_id=? AND tenant_id=? AND status='active'").bind(assignee,tenantId).first(); if(!member) return json({success:false,error:'Assignee is not an active member of this workspace.'},400); }
      const taskId=id('HYN-TSK');
      await env.DB.prepare("INSERT INTO crm_tasks (task_id,tenant_id,organization_id,title,description,status,priority,due_at,start_at,notion_blockers,completion_evidence_url,related_contact_id,related_customer_id,related_lead_ref,assigned_to_user_id,created_by,created_at,updated_at) VALUES (?,?, ?,?,?,'Open',?,?,?,?,?,?,?,?,?,?,?,?)").bind(taskId,tenantId,tenantId,title,description||null,priority,dueAt,startAt,blockers||null,completionEvidenceUrl,typeof body.relatedContactId==='string'?body.relatedContactId:null,relatedCustomerId||null,typeof body.relatedLeadRef==='string'?body.relatedLeadRef:null,assignee||null,auth.user.user_id,now,now).run();
      await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,actor_user_id,created_at) VALUES (?,?,?,'task',?,'TASK_CREATED',?,?,?)").bind(id('HYN-ACT'),tenantId,tenantId,taskId,title,auth.user.user_id,now).run();
      await enqueueNotionTaskSync(env,{taskId,organizationId:tenantId,title,description:description||null,status:'Open',priority,dueAt,startAt,assignedToUserId:assignee||null,relatedCustomerId:relatedCustomerId||null,relatedLeadRef:typeof body.relatedLeadRef==='string'?body.relatedLeadRef:null,relatedContactId:typeof body.relatedContactId==='string'?body.relatedContactId:null,blockers:blockers||null,completionEvidenceUrl,completedAt:null,updatedAt:now},'create');
      if(assignee) await env.DB.prepare("INSERT INTO crm_notifications (notification_id,tenant_id,organization_id,recipient_user_id,notification_type,title,body,entity_type,entity_id,created_at) VALUES (?,?,?,?,'TASK_ASSIGNED','Task assigned',?,'task',?,?)").bind(id('HYN-NTF'),tenantId,tenantId,assignee,title,taskId,now).run();
      return json({success:true,task:{taskId,title,description,status:'Open',priority,dueAt,assignedToUserId:assignee||null,createdAt:now}},201);
    }
    const taskMatch=path.match(/^\/api\/staff\/crm\/tasks\/([^/]+)$/);
    if(taskMatch && method==='PATCH') {
      const taskId=decodeURIComponent(taskMatch[1]);
      const task=await env.DB.prepare("SELECT * FROM crm_tasks WHERE task_id=? AND organization_id=?").bind(taskId,tenantId).first<Record<string,unknown>>();
      if(!task) return json({success:false,error:'Task not found.'},404);
      if(task.created_by!==auth.user.user_id && task.assigned_to_user_id!==auth.user.user_id && !['OWNER','ADMIN','OPERATIONS','DISPATCH'].includes(role)) return json({success:false,error:'You cannot update this task.'},403);
      const status=['Open','In Progress','Waiting','Completed','Cancelled'].includes(String(body.status))?String(body.status):String(task.status);
      const dueAt=typeof body.dueAt==='string'&&Number.isFinite(Date.parse(body.dueAt))?new Date(body.dueAt).toISOString():String(task.due_at||'')||null;
      const startAt=typeof body.startAt==='string'&&Number.isFinite(Date.parse(body.startAt))?new Date(body.startAt).toISOString():String(task.start_at||'')||null;
      const blockers=typeof body.blockers==='string'?body.blockers.trim().slice(0,2000):String(task.notion_blockers||'');
      const completionEvidenceUrl=typeof body.completionEvidenceUrl==='string'&&/^https:\/\//i.test(body.completionEvidenceUrl)?body.completionEvidenceUrl:String(task.completion_evidence_url||'');
      const priority=['Low','Normal','High','Urgent'].includes(String(body.priority))?String(body.priority):String(task.priority);
      const title=typeof body.title==='string'?body.title.trim().slice(0,200):String(task.title);
      const assigned=typeof body.assignedToUserId==='string'?body.assignedToUserId:String(task.assigned_to_user_id||'');
      if(assigned && assigned!==String(task.assigned_to_user_id||'')){const member=await env.DB.prepare("SELECT user_id FROM tenant_memberships WHERE user_id=? AND tenant_id=? AND status='active'").bind(assigned,tenantId).first();if(!member)return json({success:false,error:'Assignee is not an active workspace member.'},400);}
      await env.DB.prepare("UPDATE crm_tasks SET title=?,status=?,priority=?,assigned_to_user_id=?,due_at=?,start_at=?,notion_blockers=?,completion_evidence_url=?,completed_at=?,updated_at=? WHERE task_id=? AND organization_id=?").bind(title,status,priority,assigned||null,dueAt,startAt,blockers||null,completionEvidenceUrl||null,status==='Completed'?now:null,now,taskId,tenantId).run();
      await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,actor_user_id,created_at) VALUES (?,?,?,'task','TASK_UPDATED',?,?,?,?)").bind(id('HYN-ACT'),tenantId,tenantId,taskId,'Task '+status,auth.user.user_id,now).run();
      await enqueueNotionTaskSync(env,{taskId,organizationId:tenantId,title,description:typeof task.description==='string'?task.description:null,status,priority,dueAt,startAt,assignedToUserId:assigned||null,relatedCustomerId:typeof task.related_customer_id==='string'?task.related_customer_id:null,relatedLeadRef:typeof task.related_lead_ref==='string'?task.related_lead_ref:null,relatedContactId:typeof task.related_contact_id==='string'?task.related_contact_id:null,blockers:blockers||null,completionEvidenceUrl:completionEvidenceUrl||null,completedAt:status==='Completed'?now:null,updatedAt:now},'update');
      return json({success:true,taskId,status,priority,updatedAt:now});
    }
    if(path==='/api/staff/crm/notifications' && method==='GET') {
      const rows=await env.DB.prepare("SELECT notification_id,notification_type,title,body,entity_type,entity_id,read_at,created_at FROM crm_notifications WHERE organization_id=? AND recipient_user_id=? ORDER BY created_at DESC LIMIT 100").bind(tenantId,auth.user.user_id).all();
      return json({success:true,notifications:rows.results});
    }
    const notificationMatch=path.match(/^\/api\/staff\/crm\/notifications\/([^/]+)\/read$/);
    if(notificationMatch && method==='POST') {
      const result=await env.DB.prepare("UPDATE crm_notifications SET read_at=? WHERE notification_id=? AND organization_id=? AND recipient_user_id=?").bind(now,decodeURIComponent(notificationMatch[1]),tenantId,auth.user.user_id).run();
      return result.meta.changes?json({success:true,readAt:now}):json({success:false,error:'Notification not found.'},404);
    }
    if(path==='/api/staff/crm/activities' && method==='GET') {
      const entityType=url.searchParams.get('entityType')||'contact',entityId=url.searchParams.get('entityId')||'';
      if(!entityId || !['contact','company','lead','task','project'].includes(entityType)) return json({success:false,error:'A valid entity type and ID are required.'},400);
      const rows=await env.DB.prepare("SELECT activity_id,entity_type,entity_id,activity_type,summary,details,visibility,actor_user_id,created_at FROM crm_activities WHERE organization_id=? AND entity_type=? AND entity_id=? AND (visibility='customer' OR ?=1) ORDER BY created_at DESC LIMIT 200").bind(tenantId,entityType,entityId,(['OWNER','ADMIN','SALES','OPERATIONS','FINANCE'].includes(role)?1:0)).all();
      return json({success:true,activities:rows.results});
    }
    if(path==='/api/staff/crm/activities' && method==='POST') {
      if(!canManageCustomers && !hasHynovaPermission(role,'enquiries.manage')) return json({success:false,error:'Your role cannot add CRM activity.'},403);
      const entityType=String(body.entityType||'contact'),entityId=String(body.entityId||''),summary=typeof body.summary==='string'?body.summary.trim().slice(0,300):'',details=typeof body.details==='string'?body.details.trim().slice(0,5000):'';
      if(!entityId||!summary||!['contact','company','lead','task','project'].includes(entityType)) return json({success:false,error:'A valid entity and activity summary are required.'},400);
      const visibility=body.visibility==='customer'?'customer':'internal',activityId=id('HYN-ACT');
      await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,details,visibility,actor_user_id,created_at) VALUES (?,?,?,?,?,'NOTE',?,?,?,?,?)").bind(activityId,tenantId,tenantId,entityType,entityId,summary,details||null,visibility,auth.user.user_id,now).run();
      return json({success:true,activityId,createdAt:now},201);
    }
    if(path==='/api/staff/crm/conversations' && method==='GET') {
      if(!canViewCustomers && !hasHynovaPermission(role,'enquiries.view')) return json({success:false,error:'Conversation access is restricted.'},403);
      const rows=await env.DB.prepare("SELECT c.*,COALESCE(x.first_name || ' ' || x.last_name,x.first_name) AS contact_name FROM crm_conversations c LEFT JOIN crm_contacts x ON x.contact_id=c.contact_id WHERE c.organization_id=? ORDER BY COALESCE(c.last_message_at,c.updated_at) DESC LIMIT 200").bind(tenantId).all();
      return json({success:true,conversations:rows.results});
    }
    if(path==='/api/staff/crm/conversations' && method==='POST') {
      if(!canManageCustomers && !hasHynovaPermission(role,'enquiries.manage')) return json({success:false,error:'Your role cannot open conversations.'},403);
      const channel=String(body.channel||'internal');
      if(!['internal','email','whatsapp','phone','web'].includes(channel)) return json({success:false,error:'Unsupported conversation channel.'},400);
      const contactId=typeof body.contactId==='string'?body.contactId:'';
      const customerRecordId=typeof body.customerRecordId==='string'?body.customerRecordId:'';
      if(contactId){const c=await env.DB.prepare("SELECT contact_id FROM crm_contacts WHERE contact_id=? AND organization_id=?").bind(contactId,tenantId).first();if(!c)return json({success:false,error:'Contact not found.'},404);}
      if(customerRecordId){const c=await env.DB.prepare("SELECT record_id FROM tenant_records WHERE record_id=? AND collection='customers' AND (tenant_id=? OR organization_id=?)").bind(customerRecordId,tenantId,tenantId).first();if(!c)return json({success:false,error:'Customer record not found.'},404);}
      const conversationId=id('HYN-CONV');
      await env.DB.prepare("INSERT INTO crm_conversations (conversation_id,tenant_id,organization_id,contact_id,customer_record_id,channel,subject,status,assigned_to_user_id,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'Open',?,?,?,?)").bind(conversationId,tenantId,tenantId,contactId||null,customerRecordId||null,channel,typeof body.subject==='string'?body.subject.trim().slice(0,200):null,auth.user.user_id,auth.user.user_id,now,now).run();
      return json({success:true,conversationId},201);
    }
    const messageMatch=path.match(/^\/api\/staff\/crm\/conversations\/([^/]+)\/messages$/);
    if(messageMatch && method==='GET') {
      const conversationId=decodeURIComponent(messageMatch[1]);
      const exists=await env.DB.prepare("SELECT conversation_id FROM crm_conversations WHERE conversation_id=? AND organization_id=?").bind(conversationId,tenantId).first();
      if(!exists)return json({success:false,error:'Conversation not found.'},404);
      const rows=await env.DB.prepare("SELECT message_id,direction,channel,body,delivery_status,sender_user_id,created_at FROM crm_messages WHERE conversation_id=? AND organization_id=? ORDER BY created_at ASC LIMIT 500").bind(conversationId,tenantId).all();
      return json({success:true,messages:rows.results});
    }
    if(messageMatch && method==='POST') {
      const conversationId=decodeURIComponent(messageMatch[1]);
      const conversation=await env.DB.prepare("SELECT c.conversation_id,c.channel,c.contact_id,c.customer_record_id,x.email AS contact_email FROM crm_conversations c LEFT JOIN crm_contacts x ON x.contact_id=c.contact_id WHERE c.conversation_id=? AND c.organization_id=?").bind(conversationId,tenantId).first<{conversation_id:string;channel:string;contact_id:string|null;customer_record_id:string|null;contact_email:string|null}>();
      if(!conversation)return json({success:false,error:'Conversation not found.'},404);
      const message=typeof body.message==='string'?body.message.trim().slice(0,10000):'';
      if(!message)return json({success:false,error:'Message text is required.'},400);
      const channel=String(body.channel||conversation.channel);
      if(channel==='email'){
        if(!env.RESEND_API_KEY||!env.RESEND_FROM_EMAIL)return json({success:false,error:'Email sending is not configured. Configure RESEND_API_KEY and RESEND_FROM_EMAIL in Cloudflare before sending.'},503);
        let recipient=conversation.contact_email||'';
        if(!recipient&&conversation.customer_record_id){const customer=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE record_id=? AND collection='customers' AND (tenant_id=? OR organization_id=?)").bind(conversation.customer_record_id,tenantId,tenantId).first<{data_json:string}>();if(customer){try{const data=JSON.parse(customer.data_json) as Record<string,unknown>;recipient=String(data.purchaserEmail||data.email||'');}catch{}}}
        if(!recipient||!/^\S+@\S+\.\S+$/.test(recipient))return json({success:false,error:'This conversation has no valid customer email address. Link a contact or customer record with an email address first.'},400);
        const escaped=message.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
        const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:[recipient],subject:typeof body.subject==='string'?body.subject.slice(0,200):'HYNOVA update',text:message,html:'<div style="font-family:Arial,sans-serif;white-space:pre-wrap">'+escaped+'</div>'})});
        if(!sent.ok){console.error('CRM email send failed:',sent.status,await sent.text());return json({success:false,error:'The email provider could not send this message. No sent record was created.'},502);}
        const provider=await sent.json() as {id?:string};
        const messageId=id('HYN-MSG');
        await env.DB.batch([
          env.DB.prepare("INSERT INTO crm_messages (message_id,tenant_id,organization_id,conversation_id,direction,channel,body,provider_message_id,delivery_status,sender_user_id,created_at) VALUES (?,?,?,?,'outbound','email',?,?, 'sent',?,?)").bind(messageId,tenantId,tenantId,conversationId,message,provider.id||null,auth.user.user_id,now),
          env.DB.prepare("UPDATE crm_conversations SET last_message_at=?,updated_at=? WHERE conversation_id=? AND organization_id=?").bind(now,now,conversationId,tenantId)
        ]);
        return json({success:true,messageId,deliveryStatus:'sent',channel:'email',recipient,createdAt:now},201);
      }
      if(channel==='whatsapp')return json({success:false,error:'WhatsApp Cloud API credentials, customer opt-in and approved template configuration are required before sending. No message has been sent.'},503);
      if(channel!=='internal')return json({success:false,error:'Unsupported message channel.'},400);
      const messageId=id('HYN-MSG');
      await env.DB.batch([
        env.DB.prepare("INSERT INTO crm_messages (message_id,tenant_id,organization_id,conversation_id,direction,channel,body,delivery_status,sender_user_id,created_at) VALUES (?,?,?,?,'internal','internal',?,'internal',?,?)").bind(messageId,tenantId,tenantId,conversationId,message,auth.user.user_id,now),
        env.DB.prepare("UPDATE crm_conversations SET last_message_at=?,updated_at=? WHERE conversation_id=? AND organization_id=?").bind(now,now,conversationId,tenantId)
      ]);
      return json({success:true,messageId,deliveryStatus:'internal',createdAt:now},201);
    }
    if(path==='/api/staff/crm/companies' && method==='GET') {
      if(!canViewCustomers)return json({success:false,error:'Company access is restricted.'},403);
      const rows=await env.DB.prepare("SELECT * FROM crm_companies WHERE organization_id=? ORDER BY name LIMIT 500").bind(tenantId).all();
      return json({success:true,companies:rows.results});
    }
    if(path==='/api/staff/crm/companies' && method==='POST') {
      if(!canManageCustomers)return json({success:false,error:'Your role cannot create companies.'},403);
      const name=typeof body.name==='string'?body.name.trim().slice(0,200):'';
      if(!name)return json({success:false,error:'Company name is required.'},400);
      const companyId=id('HYN-COM');
      await env.DB.prepare("INSERT INTO crm_companies (company_id,tenant_id,organization_id,name,domain,phone,email,industry,website,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(companyId,tenantId,tenantId,name,body.domain||null,body.phone||null,body.email||null,body.industry||null,body.website||null,body.notes||null,auth.user.user_id,now,now).run();
      return json({success:true,companyId},201);
    }
    if(path==='/api/staff/crm/tags' && method==='GET') {
      if(!canViewCustomers)return json({success:false,error:'Tag access is restricted.'},403);
      const rows=await env.DB.prepare("SELECT * FROM crm_tags WHERE organization_id=? ORDER BY name").bind(tenantId).all();
      return json({success:true,tags:rows.results});
    }
    if(path==='/api/staff/crm/tags' && method==='POST') {
      if(!canManageCustomers)return json({success:false,error:'Your role cannot manage tags.'},403);
      const name=typeof body.name==='string'?body.name.trim().slice(0,60):'';
      if(!name)return json({success:false,error:'Tag name is required.'},400);
      const tagId=id('HYN-TAG');
      try { await env.DB.prepare("INSERT INTO crm_tags (tag_id,tenant_id,organization_id,name,colour,created_by,created_at) VALUES (?,?,?,?,?,?,?)").bind(tagId,tenantId,tenantId,name,typeof body.colour==='string'&&/^#[0-9A-Fa-f]{6}$/.test(body.colour)?body.colour:'#BB0D15',auth.user.user_id,now).run(); }
      catch { return json({success:false,error:'A tag with this name already exists.'},409); }
      return json({success:true,tagId},201);
    }
    if(path==='/api/staff/crm/members' && method==='GET') {
      const rows=await env.DB.prepare("SELECT u.user_id,u.display_name,u.email,tm.role FROM tenant_memberships tm JOIN users u ON u.user_id=tm.user_id WHERE tm.tenant_id=? AND tm.status='active' ORDER BY u.display_name").bind(tenantId).all();
      return json({success:true,members:rows.results});
    }
    if(path==='/api/staff/crm/custom-fields' && method==='GET') {
      if(!canViewCustomers)return json({success:false,error:'Custom fields are restricted.'},403);
      const rows=await env.DB.prepare("SELECT field_id,entity_type,field_key,label,field_type,options_json,required FROM crm_custom_fields WHERE organization_id=? ORDER BY entity_type,label").bind(tenantId).all();
      return json({success:true,fields:rows.results});
    }
    if(path==='/api/staff/crm/custom-fields' && method==='POST') {
      if(!canManageCustomers)return json({success:false,error:'Only authorised customer managers can create custom fields.'},403);
      const entityType=['contact','company','task'].includes(String(body.entityType))?String(body.entityType):'contact';
      const label=typeof body.label==='string'?body.label.trim().slice(0,80):'';
      const fieldType=['text','number','date','select','checkbox','url'].includes(String(body.fieldType))?String(body.fieldType):'text';
      const fieldKey=label.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,60);
      if(!label||!fieldKey)return json({success:false,error:'A valid field label is required.'},400);
      const fieldId=id('HYN-FLD');
      try{await env.DB.prepare("INSERT INTO crm_custom_fields (field_id,tenant_id,organization_id,entity_type,field_key,label,field_type,options_json,required,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(fieldId,tenantId,tenantId,entityType,fieldKey,label,fieldType,JSON.stringify(Array.isArray(body.options)?body.options.slice(0,30):[]),body.required===true?1:0,auth.user.user_id,now).run();}catch{return json({success:false,error:'A custom field with this label already exists for that record type.'},409);}
      return json({success:true,fieldId,fieldKey},201);
    }
    const contactTagsMatch=path.match(/^\/api\/staff\/crm\/contacts\/([^/]+)\/tags$/);
    if(contactTagsMatch && method==='POST') {
      if(!canManageCustomers)return json({success:false,error:'Your role cannot tag contacts.'},403);
      const contactId=decodeURIComponent(contactTagsMatch[1]),tagId=typeof body.tagId==='string'?body.tagId:'';
      const [contact,tag]=await Promise.all([
        env.DB.prepare("SELECT contact_id FROM crm_contacts WHERE contact_id=? AND organization_id=?").bind(contactId,tenantId).first(),
        env.DB.prepare("SELECT tag_id FROM crm_tags WHERE tag_id=? AND organization_id=?").bind(tagId,tenantId).first()
      ]);
      if(!contact||!tag)return json({success:false,error:'Contact or tag not found in this workspace.'},404);
      await env.DB.prepare("INSERT OR IGNORE INTO crm_contact_tags (contact_id,tag_id,organization_id,created_by,created_at) VALUES (?,?,?,?,?)").bind(contactId,tagId,tenantId,auth.user.user_id,now).run();
      return json({success:true,contactId,tagId},201);
    }
    if(path==='/api/staff/crm/checklists' && method==='GET') {
      if(!canViewCustomers&&!canManageProjects&&!hasHynovaPermission(role,'enquiries.view'))return json({success:false,error:'Checklist access is restricted.'},403);
      const entityType=url.searchParams.get('entityType')||'';
      const entityId=url.searchParams.get('entityId')||'';
      if(entityType&&!['contact','lead','technician_application','quote','project','job'].includes(entityType))return json({success:false,error:'Invalid checklist entity type.'},400);
      const instances=await env.DB.prepare("SELECT checklist_id,template_id,entity_type,entity_id,title,status,created_by,created_at,updated_at FROM crm_checklist_instances WHERE organization_id=? AND (?='' OR entity_type=?) AND (?='' OR entity_id=?) ORDER BY updated_at DESC LIMIT 300").bind(tenantId,entityType,entityType,entityId,entityId).all<Record<string,unknown>>();
      const ids=instances.results.map(x=>String(x.checklist_id));
      let items:Record<string,unknown[]>={};
      if(ids.length){const rows=await env.DB.prepare("SELECT checklist_item_id,checklist_id,title,description,status,priority,assigned_to_user_id,department,starts_at,due_at,completed_at,evidence_url,position FROM crm_checklist_items WHERE organization_id=? ORDER BY position,created_at").bind(tenantId).all<Record<string,unknown>>();for(const row of rows.results){const key=String(row.checklist_id);if(ids.includes(key))(items[key]||(items[key]=[])).push(row);}}
      return json({success:true,checklists:instances.results.map(x=>({...x,items:items[String(x.checklist_id)]||[]}))});
    }
    if(path==='/api/staff/crm/checklists' && method==='POST') {
      if(!canManageProjects&&!canManageCustomers&&!hasHynovaPermission(role,'enquiries.manage'))return json({success:false,error:'Your role cannot create checklists.'},403);
      const entityType=String(body.entityType||''),entityId=typeof body.entityId==='string'?body.entityId.trim():'';
      const title=typeof body.title==='string'?body.title.trim().slice(0,180):'';
      const templateId=typeof body.templateId==='string'?body.templateId:'';
      if(!entityId||!title||!['contact','lead','technician_application','quote','project','job'].includes(entityType))return json({success:false,error:'A valid linked record and checklist title are required.'},400);
      if(entityType==='contact'){const row=await env.DB.prepare("SELECT contact_id FROM crm_contacts WHERE contact_id=? AND organization_id=?").bind(entityId,tenantId).first();if(!row)return json({success:false,error:'Contact not found in this workspace.'},404);}
      if(entityType==='lead'){const row=await env.DB.prepare("SELECT lead_ref FROM lead_enquiries WHERE lead_ref=? AND (organization_id=? OR (organization_id IS NULL AND ?='hynova-platform'))").bind(entityId,tenantId,tenantId).first();if(!row)return json({success:false,error:'Enquiry not found in this workspace.'},404);}
      if(entityType==='technician_application'){if(tenantId!=='hynova-platform'||!hasHynovaPermission(role,'technicians.view'))return json({success:false,error:'Technician application checklist access is restricted.'},403);const row=await env.DB.prepare("SELECT application_ref FROM technician_applications WHERE application_ref=?").bind(entityId).first();if(!row)return json({success:false,error:'Application not found.'},404);}
      if(entityType==='quote'){const row=await env.DB.prepare("SELECT quote_ref FROM quotes WHERE quote_ref=? AND (tenant_id=? OR organization_id=?)").bind(entityId,tenantId,tenantId).first();if(!row)return json({success:false,error:'Quotation not found in this workspace.'},404);}
       if(entityType==='project'){const row=await env.DB.prepare("SELECT workflow_id FROM project_workflows WHERE workflow_id=? AND organization_id=?").bind(entityId,tenantId).first();if(!row)return json({success:false,error:'Project workflow not found in this workspace.'},404);}
      if(entityType==='job'){const row=await env.DB.prepare("SELECT job_id FROM jobs WHERE job_id=? AND (tenant_id=? OR organization_id=?)").bind(entityId,tenantId,tenantId).first();if(!row)return json({success:false,error:'Delivery job not found in this workspace.'},404);}
      if(templateId){const template=await env.DB.prepare("SELECT template_id FROM crm_checklist_templates WHERE template_id=? AND organization_id=? AND active=1").bind(templateId,tenantId).first();if(!template)return json({success:false,error:'Checklist template not found.'},404);}
      const checklistId=id('HYN-CHK');
      const batch=[env.DB.prepare("INSERT INTO crm_checklist_instances (checklist_id,tenant_id,organization_id,template_id,entity_type,entity_id,title,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'Open',?,?,?)").bind(checklistId,tenantId,tenantId,templateId||null,entityType,entityId,title,auth.user.user_id,now,now)];
      if(templateId){const templateItems=await env.DB.prepare("SELECT template_item_id,title,description,position,default_department,default_priority FROM crm_checklist_template_items WHERE template_id=? AND organization_id=? ORDER BY position").bind(templateId,tenantId).all<Record<string,unknown>>();for(const item of templateItems.results)batch.push(env.DB.prepare("INSERT INTO crm_checklist_items (checklist_item_id,tenant_id,organization_id,checklist_id,template_item_id,title,description,status,priority,department,position,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'Open',?,?,?,?,?,?)").bind(id('HYN-CHI'),tenantId,tenantId,checklistId,String(item.template_item_id),String(item.title),String(item.description||''),String(item.default_priority||'Normal'),String(item.default_department||''),Number(item.position||0),auth.user.user_id,now,now));}
      await env.DB.batch(batch);
      await env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,actor_user_id,created_at) VALUES (?,?,?,?,?,'CHECKLIST_CREATED',?,?,?)").bind(id('HYN-ACT'),tenantId,tenantId,entityType,entityId,title,auth.user.user_id,now).run();
      return json({success:true,checklistId,createdAt:now},201);
    }
    const checklistItemMatch=path.match(/^\/api\/staff\/crm\/checklist-items\/([^/]+)$/);
    if(checklistItemMatch&&method==='PATCH'){
      if(!canManageProjects&&!canManageCustomers&&!hasHynovaPermission(role,'enquiries.manage'))return json({success:false,error:'Your role cannot update checklist items.'},403);
      const itemId=decodeURIComponent(checklistItemMatch[1]);
      const item=await env.DB.prepare("SELECT i.*,c.entity_type,c.entity_id FROM crm_checklist_items i JOIN crm_checklist_instances c ON c.checklist_id=i.checklist_id AND c.organization_id=i.organization_id WHERE i.checklist_item_id=? AND i.organization_id=?").bind(itemId,tenantId).first<Record<string,unknown>>();
      if(!item)return json({success:false,error:'Checklist item not found.'},404);
      const status=['Open','In Progress','Blocked','Completed','Cancelled'].includes(String(body.status))?String(body.status):String(item.status);
      const priority=['Low','Normal','High','Urgent'].includes(String(body.priority))?String(body.priority):String(item.priority);
      const assigned=typeof body.assignedToUserId==='string'?body.assignedToUserId:String(item.assigned_to_user_id||'');
      if(assigned){const member=await env.DB.prepare("SELECT user_id FROM tenant_memberships WHERE user_id=? AND tenant_id=? AND status='active'").bind(assigned,tenantId).first();if(!member)return json({success:false,error:'Assignee is not an active workspace member.'},400);}
      const startsAt=typeof body.startsAt==='string'&&Number.isFinite(Date.parse(body.startsAt))?new Date(body.startsAt).toISOString():item.starts_at;
      const dueAt=typeof body.dueAt==='string'&&Number.isFinite(Date.parse(body.dueAt))?new Date(body.dueAt).toISOString():item.due_at;
      const evidence=typeof body.evidenceUrl==='string'?body.evidenceUrl.trim().slice(0,1000):String(item.evidence_url||'');
      await env.DB.prepare("UPDATE crm_checklist_items SET status=?,priority=?,assigned_to_user_id=?,starts_at=?,due_at=?,completed_at=?,evidence_url=?,updated_at=? WHERE checklist_item_id=? AND organization_id=?").bind(status,priority,assigned||null,startsAt||null,dueAt||null,status==='Completed'?now:null,evidence||null,now,itemId,tenantId).run();
      return json({success:true,itemId,status,priority,updatedAt:now});
    }
    if(path==='/api/staff/crm/checklist-templates' && method==='GET'){
      if(!canViewCustomers&&!canManageProjects&&!hasHynovaPermission(role,'enquiries.view'))return json({success:false,error:'Checklist template access is restricted.'},403);
      let rows=await env.DB.prepare("SELECT template_id,name,service_type,description,active,created_at,updated_at FROM crm_checklist_templates WHERE organization_id=? AND active=1 ORDER BY service_type,name").bind(tenantId).all<Record<string,unknown>>();
      if(rows.results.length===0&&['OWNER','ADMIN','OPERATIONS'].includes(role)){
        const defaults=[
          {service:'CCTV',items:['Site security assessment','Camera positioning and coverage plan','Equipment schedule and bill of materials','Cabling and power requirements','Installation and mounting','Recorder and remote-view configuration','System testing and client handover']},
          {service:'Solar',items:['Load and consumption assessment','Roof and site suitability survey','System sizing and design','Equipment schedule and bill of materials','Procurement and delivery inspection','Installation and electrical integration','Testing, commissioning and handover']},
          {service:'Networking',items:['Network and coverage assessment','Network topology and design','Equipment schedule and bill of materials','Structured cabling and termination','Network equipment installation','Configuration and security hardening','Performance testing and handover']},
          {service:'Access Control',items:['Access requirements and user groups','Door and site assessment','Hardware schedule and bill of materials','Installation and cabling','User and permission configuration','Access event and safety testing','Documentation and handover']}
        ];
        const seed=[];
        for(const template of defaults){const templateId=id('HYN-TPL');seed.push(env.DB.prepare("INSERT INTO crm_checklist_templates (template_id,tenant_id,organization_id,name,service_type,description,active,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?,?)").bind(templateId,tenantId,tenantId,template.service+' delivery checklist',template.service,'Standard HYNOVA '+template.service+' project delivery checklist.',auth.user.user_id,now,now));template.items.forEach((title,index)=>seed.push(env.DB.prepare("INSERT INTO crm_checklist_template_items (template_item_id,template_id,tenant_id,organization_id,title,position,default_department,default_priority,created_at) VALUES (?,?,?,?,?,?,?, 'Normal',?)").bind(id('HYN-TPI'),templateId,tenantId,tenantId,title,index,'OPERATIONS',now)));}
        await env.DB.batch(seed);
        rows=await env.DB.prepare("SELECT template_id,name,service_type,description,active,created_at,updated_at FROM crm_checklist_templates WHERE organization_id=? AND active=1 ORDER BY service_type,name").bind(tenantId).all<Record<string,unknown>>();
      }
      const itemRows=await env.DB.prepare("SELECT template_item_id,template_id,title,description,position,default_department,default_priority,dependency_template_item_id FROM crm_checklist_template_items WHERE organization_id=? ORDER BY template_id,position").bind(tenantId).all<Record<string,unknown>>();
      return json({success:true,templates:rows.results.map(t=>({...t,items:itemRows.results.filter(i=>i.template_id===t.template_id)}))});
    }
    if(path==='/api/staff/crm/checklist-templates' && method==='POST'){
      if(!canManageProjects&&!canManageCustomers)return json({success:false,error:'Only authorised project or customer managers can create checklist templates.'},403);
      const name=typeof body.name==='string'?body.name.trim().slice(0,160):'';
      const serviceType=typeof body.serviceType==='string'?body.serviceType.trim().slice(0,80):'';
      const description=typeof body.description==='string'?body.description.trim().slice(0,1000):'';
      const items=Array.isArray(body.items)?body.items.slice(0,100):[];
      if(!name||!serviceType||!items.length)return json({success:false,error:'Template name, service type and at least one checklist item are required.'},400);
      const templateId=id('HYN-TPL');
      const batch=[env.DB.prepare("INSERT INTO crm_checklist_templates (template_id,tenant_id,organization_id,name,service_type,description,active,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?,?)").bind(templateId,tenantId,tenantId,name,serviceType,description||null,auth.user.user_id,now,now)];
      items.forEach((raw,index)=>{const item=raw as Record<string,unknown>;const itemTitle=typeof item.title==='string'?item.title.trim().slice(0,200):'';if(itemTitle)batch.push(env.DB.prepare("INSERT INTO crm_checklist_template_items (template_item_id,template_id,tenant_id,organization_id,title,description,position,default_department,default_priority,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(id('HYN-TPI'),templateId,tenantId,tenantId,itemTitle,typeof item.description==='string'?item.description.slice(0,1000):null,index,typeof item.department==='string'?item.department.slice(0,80):null,['Low','Normal','High','Urgent'].includes(String(item.priority))?String(item.priority):'Normal',now));});
      await env.DB.batch(batch);
      return json({success:true,templateId,createdAt:now},201);
    }

    if(path==='/api/staff/crm/reports' && method==='GET') {
      const dashboardRoles=['OWNER','ADMIN','FOUNDER','EXECUTIVE','SALES','OPERATIONS','DISPATCH','FINANCE'];
      if(!dashboardRoles.includes(role))return json({success:false,error:'This dashboard is not available to your account role.'},403);
      const report:Record<string,unknown>={};
      if(hasHynovaPermission(role,'customers.view')){
        report.contacts=await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN lifecycle_stage='Lead' THEN 1 ELSE 0 END) AS leads, SUM(CASE WHEN lifecycle_stage='Customer' THEN 1 ELSE 0 END) AS customers FROM crm_contacts WHERE organization_id=?").bind(tenantId).first();
      }
      if(hasHynovaPermission(role,'projects.view')){
        const tasksAreAssignedOnly=['DISPATCH','SALES','FINANCE','EXECUTIVE'].includes(role);
        const taskSql=tasksAreAssignedOnly
          ? "SELECT COUNT(*) AS total, SUM(CASE WHEN status='Open' THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN status='Completed' THEN 1 ELSE 0 END) AS completed, SUM(CASE WHEN due_at IS NOT NULL AND due_at<? AND status NOT IN ('Completed','Cancelled') THEN 1 ELSE 0 END) AS overdue FROM crm_tasks WHERE organization_id=? AND assigned_to_user_id=?"
          : "SELECT COUNT(*) AS total, SUM(CASE WHEN status='Open' THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN status='Completed' THEN 1 ELSE 0 END) AS completed, SUM(CASE WHEN due_at IS NOT NULL AND due_at<? AND status NOT IN ('Completed','Cancelled') THEN 1 ELSE 0 END) AS overdue FROM crm_tasks WHERE organization_id=?";
        report.tasks=tasksAreAssignedOnly
          ? await env.DB.prepare(taskSql).bind(now,tenantId,auth.user.user_id).first()
          : await env.DB.prepare(taskSql).bind(now,tenantId).first();
      }
      if(hasHynovaPermission(role,'enquiries.view')){
        const [conversations,enquiries]=await Promise.all([
          env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='Open' THEN 1 ELSE 0 END) AS open FROM crm_conversations WHERE organization_id=?").bind(tenantId).first(),
          env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN follow_up_status='New' THEN 1 ELSE 0 END) AS new_count, SUM(CASE WHEN follow_up_status='Converted' THEN 1 ELSE 0 END) AS converted FROM lead_enquiries WHERE organization_id=? OR (organization_id IS NULL AND ?='hynova-platform')").bind(tenantId,tenantId).first()
        ]);
        report.conversations=conversations;
        report.enquiries=enquiries;
      }
      if(hasHynovaPermission(role,'quotes.view')){
        report.quotes=await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='Accepted' THEN 1 ELSE 0 END) AS accepted FROM quotes WHERE tenant_id=? OR organization_id=?").bind(tenantId,tenantId).first();
      }
      if(hasHynovaPermission(role,'projects.view')&&role!=='DISPATCH'){
        report.jobs=await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status NOT IN ('Completed','Cancelled','Closed') THEN 1 ELSE 0 END) AS active FROM jobs WHERE tenant_id=? OR organization_id=?").bind(tenantId,tenantId).first();
      }
      if(hasHynovaPermission(role,'invoices.view')){
        const invoices=await env.DB.prepare("SELECT COUNT(*) AS invoices FROM invoices WHERE tenant_id=? OR organization_id=?").bind(tenantId,tenantId).first();
        const finance:Record<string,unknown>={invoices:invoices?.invoices??0};
        if(hasHynovaPermission(role,'payments.view')){
          const amounts=await env.DB.prepare("SELECT SUM(CASE WHEN status='paid' THEN amount_kes ELSE 0 END) AS paid_kes, SUM(CASE WHEN status='issued' THEN amount_kes ELSE 0 END) AS outstanding_kes FROM invoices WHERE tenant_id=? OR organization_id=?").bind(tenantId,tenantId).first();
          Object.assign(finance,amounts||{});
        }
        report.finance=finance;
      }
      return json({success:true,report,generatedAt:now});
    }
    if(path==='/api/staff/crm/automations' && method==='GET') {
      if(!['OWNER','ADMIN'].includes(role))return json({success:false,error:'Automation administration is restricted to Owner and Admin.'},403);
      const rows=await env.DB.prepare("SELECT * FROM crm_automation_rules WHERE organization_id=? ORDER BY created_at DESC").bind(tenantId).all();
      return json({success:true,rules:rows.results});
    }
    if(path==='/api/staff/crm/automations' && method==='POST') {
      if(!['OWNER','ADMIN'].includes(role))return json({success:false,error:'Only Owner or Admin may configure automations.'},403);
      const name=typeof body.name==='string'?body.name.trim().slice(0,160):'';
      const trigger=typeof body.triggerEvent==='string'?body.triggerEvent.trim().slice(0,100):'';
      if(!name||!trigger)return json({success:false,error:'Rule name and trigger are required.'},400);
      const ruleId=id('HYN-AUTO');
      await env.DB.prepare("INSERT INTO crm_automation_rules (rule_id,tenant_id,organization_id,name,trigger_event,conditions_json,actions_json,enabled,requires_approval,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,0,1,?,?,?)").bind(ruleId,tenantId,tenantId,name,trigger,JSON.stringify(body.conditions||{}),JSON.stringify(body.actions||[]),auth.user.user_id,now,now).run();
      return json({success:true,ruleId,enabled:false,requiresApproval:true},201);
    }
    const recordStageMatch=path.match(/^\/api\/staff\/crm\/records\/([^/]+)\/([^/]+)\/stage$/);
    if(recordStageMatch && method==='PATCH') {
      if(!canManageProjects && !hasHynovaPermission(role,'enquiries.manage'))return json({success:false,error:'Your role cannot move workflow records.'},403);
      const collection=decodeURIComponent(recordStageMatch[1]),recordId=decodeURIComponent(recordStageMatch[2]);
      const allowedCollections=['jobs','siteSurveys','maintenance','warranties','signoffs','quotes','dispatches'];
      if(!allowedCollections.includes(collection))return json({success:false,error:'This record type cannot be moved through this endpoint.'},400);
      const stage=typeof body.stage==='string'?body.stage.trim().slice(0,80):'';
      if(!stage)return json({success:false,error:'A destination stage is required.'},400);
      const row=await env.DB.prepare("SELECT data_json FROM tenant_records WHERE record_id=? AND collection=? AND (tenant_id=? OR organization_id=?)").bind(recordId,collection,tenantId,tenantId).first<{data_json:string}>();
      if(!row)return json({success:false,error:'Workflow record not found.'},404);
      let data:Record<string,unknown>;try{data=JSON.parse(row.data_json) as Record<string,unknown>}catch{return json({success:false,error:'Record data is invalid.'},409)}
      const previous=String(data.status||data.lifecycleStatus||'Unassigned');
      data.status=stage;
      await env.DB.batch([
        env.DB.prepare("UPDATE tenant_records SET data_json=?,updated_at=? WHERE record_id=? AND collection=? AND (tenant_id=? OR organization_id=?)").bind(JSON.stringify(data),now,recordId,collection,tenantId,tenantId),
        env.DB.prepare("INSERT INTO crm_stage_history (history_id,tenant_id,organization_id,entity_type,entity_id,from_stage,to_stage,actor_user_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(id('HYN-STG'),tenantId,tenantId,collection,recordId,previous,stage,auth.user.user_id,now),
        env.DB.prepare("INSERT INTO crm_activities (activity_id,tenant_id,organization_id,entity_type,entity_id,activity_type,summary,details,actor_user_id,created_at) VALUES (?,?,?,'project',?,'STAGE_CHANGED',?,?,?,?)").bind(id('HYN-ACT'),tenantId,tenantId,recordId,previous+' → '+stage,collection,auth.user.user_id,now)
      ]);
      return json({success:true,recordId,collection,previousStage:previous,stage,updatedAt:now});
    }
  }

  return json({ success: false, error: `Cloudflare API route not migrated yet: ${method} ${path}` }, 501);
};

export const onRequest = async (context: { request: Request; env: Env }): Promise<Response> => {
  const originHeaders = getOriginHeaders(context.request);
  try {
    const missing = missingRuntimeConfiguration(context.env);
    if (missing.length > 0) {
      return json({
        success: false,
        error: 'Required runtime configuration is missing.',
        missing
      }, 503, originHeaders);
    }
    const response = await handleRequest(context.request, context.env);
    originHeaders.forEach((value, key) => {
      if (!response.headers.has(key)) response.headers.set(key, value);
    });
    return response;
  } catch (error) {
    console.error('Cloudflare API request failed:', error);
    return json({ success: false, error: 'The request could not be completed.' }, 500, originHeaders);
  }
};
