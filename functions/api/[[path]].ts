import { buildPreliminaryAssessment } from '../shared/recommendation-policy';
import { calculateTechnicianProjectPricing } from '../shared/hynova-technician-pricing';
import { isAllowedProjectWorkflowTransition } from '../shared/project-workflow';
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
  BUSINESS_NOTIFICATION_EMAIL?: string;
  RESEND_FROM_EMAIL?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  IDENTITY_HASH_KEY?: string;
  TECHNICIAN_APPLICATION_GLOBAL_DAILY_LIMIT?: string;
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

const hmacSha256 = async (secret: string, value: string): Promise<string> => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
};
const verifyTurnstile = async (token: string, secret: string, ip: string): Promise<boolean> => {
  if (!token || !secret) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
    });
    const result = await response.json() as { success?: boolean; action?: string };
    return response.ok && result.success === true;
  } catch { return false; }
};
const incrementApplicationLimit = async (env: Env, bucket: string, nowMs: number, windowMs: number): Promise<number> => {
  await env.DB.prepare(`INSERT INTO technician_application_rate_limits (bucket_key, window_started_at, request_count, updated_at)
    VALUES (?, ?, 1, ?) ON CONFLICT(bucket_key) DO UPDATE SET
    request_count = CASE WHEN window_started_at <= ? THEN 1 ELSE request_count + 1 END,
    window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END,
    updated_at = excluded.updated_at`)
    .bind(bucket, nowMs, nowMs, nowMs - windowMs, nowMs - windowMs).run();
  const row = await env.DB.prepare('SELECT request_count FROM technician_application_rate_limits WHERE bucket_key = ?')
    .bind(bucket).first<{ request_count: number }>();
  return row?.request_count || 0;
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
const getOriginHeaders = (request: Request): Headers => {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  if (origin) {
    const allowed = /^https:\/\/([a-z0-9-]+\.)?hynovaenterprises\.com$/i.test(origin)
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
};
type LeadEmailPayload = {
  lead_ref: string; customer_name: string; customer_phone: string; customer_email: string;
  requested_service: string; customer_request: string; county: string; town: string;
};
const sendLeadEmails = async (env: Env, lead: LeadEmailPayload): Promise<{ status: 'sent' | 'partial' | 'failed'; error: string | null }> => {
  if (!env.RESEND_API_KEY || !env.BUSINESS_NOTIFICATION_EMAIL || !env.RESEND_FROM_EMAIL) return { status: 'failed', error: 'Email notification provider is not configured.' };
  if (!lead.customer_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.customer_email)) return { status: 'failed', error: 'A valid customer email is required for both enquiry copies.' };
  const common = [
    `Enquiry reference: ${lead.lead_ref}`, `Name: ${lead.customer_name}`, `Phone: ${lead.customer_phone}`,
    `Email: ${lead.customer_email}`, `Service requested: ${lead.requested_service}`,
    `Customer request: ${lead.customer_request}`, `Location: ${lead.town}, ${lead.county}`
  ];
  const messages = [
    { recipient: env.BUSINESS_NOTIFICATION_EMAIL, suffix: 'business', subject: `New HYNOVA website enquiry: ${lead.lead_ref}`, text: [...common, 'Follow-up status: New'].join('\n') },
    { recipient: lead.customer_email, suffix: 'customer', subject: `We received your HYNOVA enquiry: ${lead.lead_ref}`, text: [`Jambo ${lead.customer_name},`, '', 'Thank you for contacting HYNOVA Enterprises. Here is a copy of your enquiry for your records:', '', ...common, '', 'Our team will review your request and contact you to agree on the next step. This acknowledgement is not a confirmed survey booking or final quotation.', '', 'HYNOVA Enterprises'].join('\n') }
  ];
  const results = await Promise.allSettled(messages.map(async (message) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `hynova-lead-${lead.lead_ref}-${message.suffix}` },
      body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [message.recipient], subject: message.subject, text: message.text })
    });
    if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status} for ${message.suffix} copy`);
  }));
  const sent = results.filter((result) => result.status === 'fulfilled').length;
  const errors = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map((result) => result.reason instanceof Error ? result.reason.message : 'Email delivery failed');
  return { status: sent === 2 ? 'sent' : sent === 1 ? 'partial' : 'failed', error: errors.length ? errors.join('; ').slice(0, 240) : null };
};
type TechnicianStatusEmail = { applicationRef: string; fullName: string; email: string; status: 'UNDER VERIFICATION' | 'APPROVED' | 'REJECTED' };
const sendTechnicianStatusEmail = async (env: Env, application: TechnicianStatusEmail): Promise<{ status: 'sent' | 'failed' | 'pending_configuration'; error: string | null }> => {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) return { status: 'pending_configuration', error: 'Resend notification configuration is incomplete.' };
  if (!application.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(application.email)) return { status: 'failed', error: 'Applicant email address is invalid.' };
  const messages: Record<TechnicianStatusEmail['status'], { subject: string; body: string }> = {
    'UNDER VERIFICATION': { subject: `HYNOVA application update: verification in progress — ${application.applicationRef}`, body: `Hello ${application.fullName},\n\nYour HYNOVA technician application (${application.applicationRef}) has moved to UNDER VERIFICATION. Our operations team is carrying out additional checks. We will contact you if any further information is required.\n\nThis is not yet an approval or an offer of work. Please keep your application reference for future communication.\n\nKind regards,\nHYNOVA Enterprises` },
    APPROVED: { subject: `Your HYNOVA technician application has been approved — ${application.applicationRef}`, body: `Hello ${application.fullName},\n\nGood news. Your application to join the HYNOVA technician network (${application.applicationRef}) has been APPROVED.\n\nOur operations team will contact you with the next onboarding steps, including any outstanding profile, compliance or orientation requirements. Approval does not guarantee an immediate project assignment; assignments depend on customer demand, location, skills and availability.\n\nPlease keep your application reference for future communication.\n\nWelcome to the HYNOVA network.\n\nKind regards,\nHYNOVA Enterprises` },
    REJECTED: { subject: `HYNOVA technician application update — ${application.applicationRef}`, body: `Hello ${application.fullName},\n\nThank you for your interest in joining the HYNOVA technician network and for the time you invested in your application (${application.applicationRef}). After review, we are unable to approve your application at this time.\n\nIf you have questions about the process or believe additional information should be considered, please contact HYNOVA Enterprises and quote your application reference.\n\nWe appreciate your interest and wish you well.\n\nKind regards,\nHYNOVA Enterprises` }
  };
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `hynova-technician-status-${application.applicationRef}-${application.status.toLowerCase().replace(/[^a-z]+/g, '-')}` },
      body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [application.email], subject: messages[application.status].subject, text: messages[application.status].body })
    });
    if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
    return { status: 'sent', error: null };
  } catch (error) {
    return { status: 'failed', error: error instanceof Error ? error.message.slice(0, 240) : 'Applicant status email failed.' };
  }
};
const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character] || character));
type LeadFollowUpStatus = 'New' | 'Contacted' | 'Survey Requested' | 'Survey Booked' | 'Survey Completed' | 'Quote Prepared' | 'Converted' | 'Closed';
type LeadStatusRow = {
  lead_ref: string; customer_name: string; customer_phone: string; customer_email: string | null;
  requested_service: string; customer_request: string; county: string; town: string;
  follow_up_status: LeadFollowUpStatus;
};
type LeadStatusNotificationRow = {
  notification_id: string; lead_ref: string; previous_status: LeadFollowUpStatus; new_status: LeadFollowUpStatus;
  idempotency_key: string | null; actor_user_id: string | null; recipient_email: string; subject: string; delivery_status: string;
  attempts: number; last_error: string | null; triggered_at: string; sent_at: string | null; updated_at: string;
};
const LEAD_FOLLOW_UP_STATUSES: LeadFollowUpStatus[] = [
  'New', 'Contacted', 'Survey Requested', 'Survey Booked', 'Survey Completed', 'Quote Prepared', 'Converted', 'Closed'
];
const LEAD_STATUS_MESSAGES: Record<LeadFollowUpStatus, { subject: string; heading: string; message: string; nextStep: string }> = {
  'New': { subject: 'Your HYNOVA enquiry is now open', heading: 'Your enquiry is open', message: 'Your enquiry has been marked as new or reopened for our team to review.', nextStep: 'A HYNOVA team member will review your request and contact you about the appropriate next step.' },
  'Contacted': { subject: 'HYNOVA has started handling your enquiry', heading: 'Your enquiry is being handled', message: 'A member of the HYNOVA team has marked your enquiry as contacted and is following it up.', nextStep: 'If we need any additional information, our team will contact you using the details you provided.' },
  'Survey Requested': { subject: 'Your HYNOVA site survey has been requested', heading: 'Site survey requested', message: 'We have recorded your request for a site survey.', nextStep: 'Our team will coordinate with you to confirm a suitable appointment. This update is a request acknowledgement, not a confirmed booking.' },
  'Survey Booked': { subject: 'Your HYNOVA site survey is booked', heading: 'Your site survey is booked', message: 'Our team has updated your enquiry to confirm that a site survey has been booked.', nextStep: 'Please refer to the appointment details agreed with our team. If you have not yet received the date or time, contact us and we will confirm the arrangements.' },
  'Survey Completed': { subject: 'Your HYNOVA site survey is complete', heading: 'Site survey completed', message: 'The site assessment associated with your enquiry has been marked as complete.', nextStep: 'Our team will review the assessment and advise you of the next steps, including any quotation or clarification required.' },
  'Quote Prepared': { subject: 'Your HYNOVA quotation has been prepared', heading: 'Your quotation has been prepared', message: 'Our team has prepared the quotation for your requested service.', nextStep: 'A HYNOVA representative will share or follow up on the quotation through the agreed communication channel. Please contact us if you need another copy.' },
  'Converted': { subject: 'Thank you for proceeding with HYNOVA', heading: 'Thank you for choosing HYNOVA', message: 'Your enquiry has been marked as converted, indicating that you have agreed to proceed with the proposed service.', nextStep: 'Our team will coordinate the next project steps with you. Any schedule, scope and delivery arrangements will be confirmed separately.' },
  'Closed': { subject: 'Your HYNOVA enquiry has been closed', heading: 'Your enquiry is now closed', message: 'Our team has marked this enquiry as closed.', nextStep: 'If you still need assistance or would like to continue the discussion, contact HYNOVA and quote your enquiry reference.' }
};
const buildLeadStatusSubject = (leadRef: string, status: LeadFollowUpStatus): string =>
  `HYNOVA enquiry update: ${LEAD_STATUS_MESSAGES[status].subject} — ${leadRef}`;
const sendLeadStatusEmail = async (
  env: Env, lead: LeadStatusRow,
  notification: { notification_id: string; previous_status: LeadFollowUpStatus; new_status: LeadFollowUpStatus; recipient_email: string; subject: string; triggered_at: string }
): Promise<{ status: 'sent' | 'failed' | 'pending_configuration'; error: string | null }> => {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) return { status: 'pending_configuration', error: 'Resend email configuration is incomplete.' };
  if (!notification.recipient_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(notification.recipient_email)) {
    return { status: 'failed', error: 'The customer email address is missing or invalid.' };
  }
  const copy = LEAD_STATUS_MESSAGES[notification.new_status];
  const updatedAt = new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(notification.triggered_at));
  const textBody = [
    `Hello ${lead.customer_name},`, '', copy.message, '', copy.nextStep, '',
    `Enquiry reference: ${lead.lead_ref}`, `Service requested: ${lead.requested_service}`,
    `Previous status: ${notification.previous_status}`, `Current status: ${notification.new_status}`,
    `Update date and time: ${updatedAt} (East Africa Time)`, `Location: ${lead.town}, ${lead.county}`,
    '', 'For assistance, contact HYNOVA Enterprises:', 'Phone: 0727 547 310',
    'Email: info@hynovaenterprises.com', 'Website: https://hynovaenterprises.com/',
    '', 'LIMITLESS ACCESS', 'HYNOVA ENTERPRISES'
  ].join('\n');
  const htmlBody = `<div style="margin:0;padding:28px 12px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#2D2D2D"><div style="max-width:620px;margin:0 auto;background:#FFFFFF;border:1px solid #e5e5e5;border-radius:12px;overflow:hidden"><div style="padding:22px 28px;background:#2D2D2D;color:#FFFFFF"><div style="font-size:22px;font-weight:800;letter-spacing:1px">HYNOVA ENTERPRISES</div><div style="margin-top:5px;color:#F1CFD0;font-size:11px;letter-spacing:2px">LIMITLESS ACCESS</div></div><div style="padding:28px"><p>Hello ${escapeHtml(lead.customer_name)},</p><h1 style="margin:0 0 14px;color:#BB0D15;font-size:22px">${escapeHtml(copy.heading)}</h1><p style="line-height:1.65">${escapeHtml(copy.message)}</p><p style="line-height:1.65">${escapeHtml(copy.nextStep)}</p><div style="margin:22px 0;padding:16px;border:1px solid #e5e5e5;border-left:4px solid #BB0D15;border-radius:8px"><div style="font-size:12px;color:#777">ENQUIRY REFERENCE</div><div style="font-weight:800;margin:4px 0 14px">${escapeHtml(lead.lead_ref)}</div><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><td style="padding:7px 0;color:#666">Service requested</td><td style="padding:7px 0;font-weight:600">${escapeHtml(lead.requested_service)}</td></tr><tr><td style="padding:7px 0;color:#666">Previous status</td><td style="padding:7px 0">${escapeHtml(notification.previous_status)}</td></tr><tr><td style="padding:7px 0;color:#666">Current status</td><td style="padding:7px 0;font-weight:700;color:#BB0D15">${escapeHtml(notification.new_status)}</td></tr><tr><td style="padding:7px 0;color:#666">Updated</td><td style="padding:7px 0">${escapeHtml(updatedAt)} EAT</td></tr></table></div><p style="line-height:1.6">For assistance, contact us on <strong>0727 547 310</strong> or <a href="mailto:info@hynovaenterprises.com" style="color:#BB0D15">info@hynovaenterprises.com</a>.</p></div><div style="padding:16px 28px;background:#2D2D2D;color:#FFFFFF;font-size:12px">HYNOVA ENTERPRISES · <a href="https://hynovaenterprises.com/" style="color:#FFFFFF">hynovaenterprises.com</a></div></div></div>`;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `hynova-enquiry-status-${notification.notification_id}` },
      body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [notification.recipient_email], subject: notification.subject, text: textBody, html: htmlBody })
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 160);
      throw new Error(`Resend returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    return { status: 'sent', error: null };
  } catch (error) {
    return { status: 'failed', error: error instanceof Error ? error.message.slice(0, 240) : 'Customer status email failed.' };
  }
};
type LeadStatusTransitionOutcome = {
  outcome: 'changed' | 'unchanged' | 'duplicate' | 'not_found' | 'conflict';
  previousStatus?: LeadFollowUpStatus; newStatus?: LeadFollowUpStatus;
  notification?: LeadStatusNotificationRow | null; error?: string;
};
const transitionLeadStatus = async (
  env: Env,
  input: { leadRef: string; organizationId: string; newStatus: LeadFollowUpStatus; actorUserId: string; idempotencyKey?: string | null }
): Promise<LeadStatusTransitionOutcome> => {
  const key = input.idempotencyKey?.trim() || null;
  if (key) {
    const existing = await env.DB.prepare('SELECT * FROM website_enquiry_status_notifications WHERE idempotency_key = ?')
      .bind(key).first<LeadStatusNotificationRow>();
    if (existing) {
      if (existing.lead_ref !== input.leadRef || existing.new_status !== input.newStatus) return { outcome: 'conflict', error: 'This idempotency key was already used for a different enquiry update.' };
      return { outcome: 'duplicate', previousStatus: existing.previous_status, newStatus: existing.new_status, notification: existing };
    }
  }
  const lead = await env.DB.prepare(`SELECT lead_ref, customer_name, customer_phone, customer_email, requested_service,
      customer_request, county, town, follow_up_status
    FROM lead_enquiries WHERE lead_ref = ? AND organization_id = ?`)
    .bind(input.leadRef, input.organizationId).first<LeadStatusRow>();
  if (!lead) return { outcome: 'not_found' };
  if (lead.follow_up_status === input.newStatus) return { outcome: 'unchanged', previousStatus: lead.follow_up_status, newStatus: input.newStatus };
  const notificationId = `wen_${randomHex(12)}`;
  const now = new Date().toISOString();
  const recipient = (lead.customer_email || '').trim().toLowerCase();
  const subject = buildLeadStatusSubject(lead.lead_ref, input.newStatus);
  try {
    const results = await env.DB.batch([
      env.DB.prepare(`UPDATE lead_enquiries SET follow_up_status = ?, updated_at = ?
        WHERE lead_ref = ? AND organization_id = ? AND follow_up_status = ? AND follow_up_status <> ?`)
        .bind(input.newStatus, now, input.leadRef, input.organizationId, lead.follow_up_status, input.newStatus),
      env.DB.prepare(`INSERT INTO website_enquiry_status_notifications
        (notification_id, lead_ref, previous_status, new_status, idempotency_key, actor_user_id, recipient_email, subject,
         delivery_status, attempts, last_error, triggered_at, sent_at, created_at, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?, NULL, ?, ?
        WHERE changes() = 1`)
        .bind(notificationId, input.leadRef, lead.follow_up_status, input.newStatus, key, input.actorUserId, recipient, subject, now, now, now)
    ]);
    if ((results[0]?.meta?.changes || 0) !== 1 || (results[1]?.meta?.changes || 0) !== 1) {
      const latest = await env.DB.prepare('SELECT follow_up_status FROM lead_enquiries WHERE lead_ref = ? AND organization_id = ?')
        .bind(input.leadRef, input.organizationId).first<{ follow_up_status: LeadFollowUpStatus }>();
      return latest?.follow_up_status === input.newStatus
        ? { outcome: 'unchanged', previousStatus: lead.follow_up_status, newStatus: input.newStatus }
        : { outcome: 'conflict', error: 'The enquiry status changed concurrently. Refresh the enquiry and try again.' };
    }
  } catch (error) {
    if (key) {
      const existing = await env.DB.prepare('SELECT * FROM website_enquiry_status_notifications WHERE idempotency_key = ?')
        .bind(key).first<LeadStatusNotificationRow>();
      if (existing && existing.lead_ref === input.leadRef && existing.new_status === input.newStatus) return { outcome: 'duplicate', previousStatus: existing.previous_status, newStatus: existing.new_status, notification: existing };
      if (existing) return { outcome: 'conflict', error: 'This idempotency key was already used for a different enquiry update.' };
    }
    throw error;
  }
  const delivery = await sendLeadStatusEmail(env, lead, {
    notification_id: notificationId, previous_status: lead.follow_up_status, new_status: input.newStatus,
    recipient_email: recipient, subject, triggered_at: now
  });
  const sentAt = delivery.status === 'sent' ? new Date().toISOString() : null;
  await env.DB.prepare(`UPDATE website_enquiry_status_notifications
    SET delivery_status = ?, attempts = CASE WHEN ? = 'pending_configuration' THEN attempts ELSE attempts + 1 END,
        last_error = ?, sent_at = ?, updated_at = ?
    WHERE notification_id = ?`)
    .bind(delivery.status, delivery.status, delivery.error, sentAt, new Date().toISOString(), notificationId).run();
  const notification = await env.DB.prepare('SELECT * FROM website_enquiry_status_notifications WHERE notification_id = ?')
    .bind(notificationId).first<LeadStatusNotificationRow>();
  return { outcome: 'changed', previousStatus: lead.follow_up_status, newStatus: input.newStatus, notification };
};

const buildWorkflowQuotePdf = (workflow: Record<string, unknown>): ArrayBuffer => {
  const clean = (value: unknown) => String(value ?? '').normalize('NFKD').replace(/[^\x20-\x7E]/g, '?').replace(/[\\()]/g, (c) => `\\${c}`);
  const lines = [
    'HYNOVA ENTERPRISES',
    'PROJECT QUOTATION',
    `Quote reference: ${workflow.quote_ref}`,
    `Enquiry reference: ${workflow.lead_ref}`,
    `Customer: ${workflow.customer_name}`,
    `Email: ${workflow.customer_email || 'Not supplied'}`,
    `Phone: ${workflow.customer_phone}`,
    `Location: ${workflow.town}, ${workflow.county}`,
    '',
    'REQUESTED SERVICE',
    String(workflow.requested_service || ''),
    '',
    'APPROVED SCOPE',
    ...String(workflow.project_scope || '').match(/.{1,88}(?:\s|$)/g) || [String(workflow.project_scope || '')],
    '',
    `Published package / equipment and materials: KES ${Number(workflow.hardware_subtotal_kes || 0).toLocaleString('en-KE')}`,
    `Labour and installation: KES ${Number(workflow.labour_kes || 0).toLocaleString('en-KE')}`,
    `Subtotal: KES ${(Number(workflow.hardware_subtotal_kes || 0) + Number(workflow.labour_kes || 0)).toLocaleString('en-KE')}`,
    `VAT (16%): KES ${Number(workflow.vat_kes || 0).toLocaleString('en-KE')}`,
    `TOTAL INCLUDING VAT: KES ${Number(workflow.grand_total_kes || 0).toLocaleString('en-KE')}`,
    '',
    'Validity: 14 days from approval.',
    'Final site conditions and any exclusions are subject to the approved written scope.',
    'This quotation is issued by HYNOVA Enterprises.'
  ];
  const commands = ['BT', '/F1 10 Tf', '50 790 Td', '14 TL'];
  lines.slice(0, 52).forEach((line, index) => {
    if (index) commands.push('T*');
    commands.push(`(${clean(line)}) Tj`);
  });
  commands.push('ET');
  const stream = commands.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${new TextEncoder().encode(stream).length} >>\nstream\n${stream}\nendstream`
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf).buffer as ArrayBuffer;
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
  const body = method === 'POST' || method === 'PATCH' ? await parseBody(request) : {};
  if (method === 'GET' && path === '/api/health') {
    return json({ success: true, service: 'HYNOVA Cloudflare API', timestamp: new Date().toISOString() });
  }
  if (method === 'POST' && path === '/api/auth/google/session') {
    const token = getBearerToken(request);
    if (!token) return json({ success: false, error: 'Firebase ID token is required.' }, 401);
    let claims: FirebaseClaims;
    try {
      claims = await verifyFirebaseIdToken(token, env);
    } catch {
      return json({ success: false, error: 'Google sign-in could not be verified.' }, 401);
    }
    if (!claims.email || claims.email_verified !== true) return json({ success: false, error: 'A verified Google email is required.' }, 403);
    const user = await findUserByFirebaseUid(env, claims);
    const memberships = await getMemberships(env, user.user_id);
    const platformAdmin = getPlatformAdminUids(env).has(claims.sub);
    if (!memberships.length && !platformAdmin) {
      return json({ success: false, error: 'This Google account has no organization access. Ask an organization administrator for an invitation.' }, 403);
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
  if (method === 'POST' && path === '/api/auth/customer/register') {
    const token = getBearerToken(request);
    if (!token) return json({ success: false, error: 'Firebase ID token is required.' }, 401);
    let claims: FirebaseClaims;
    try {
      claims = await verifyFirebaseIdToken(token, env);
    } catch {
      return json({ success: false, error: 'Your sign-in could not be verified. Please sign in again.' }, 401);
    }
    if (!claims.email || claims.email_verified !== true) {
      return json({ success: false, error: 'Verify your email address before creating a HYNOVA customer account.' }, 403);
    }

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.replace(/[\s()-]/g, '') : '';
    if (fullName.length < 2 || fullName.length > 120) {
      return json({ success: false, error: 'Enter your full name (2–120 characters).' }, 400);
    }
    if (!/^\+?\d{8,15}$/.test(phone)) {
      return json({ success: false, error: 'Enter a valid phone number including the country code where applicable.' }, 400);
    }

    const user = await findUserByFirebaseUid(env, { ...claims, name: fullName });
    const phoneOwner = await env.DB.prepare(
      'SELECT user_id FROM users WHERE phone = ? AND user_id <> ?'
    ).bind(phone, user.user_id).first<{ user_id: string }>();
    if (phoneOwner) return json({ success: false, error: 'That phone number is already linked to another account.' }, 409);

    const existingCustomer = await env.DB.prepare(
      `SELECT tm.tenant_id, tm.status, t.status AS tenant_status
       FROM tenant_memberships tm
       JOIN tenants t ON t.tenant_id = tm.tenant_id
       WHERE tm.user_id = ? AND tm.role = 'CUSTOMER'`
    ).bind(user.user_id).first<{ tenant_id: string; status: string; tenant_status: string }>();
    if (existingCustomer?.status === 'suspended' || existingCustomer?.tenant_status === 'suspended') {
      return json({ success: false, error: 'This customer account is suspended. Please contact HYNOVA support.' }, 403);
    }

    const tenantId = existingCustomer?.tenant_id || `customer_${user.user_id}`;
    if (!existingCustomer) {
      const now = new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare(
          "INSERT OR IGNORE INTO tenants (tenant_id, tenant_type, name, status, created_at) VALUES (?, 'customer', ?, 'active', ?)"
        ).bind(tenantId, `${fullName} — HYNOVA Customer`, now),
        env.DB.prepare(`
          INSERT INTO tenant_memberships (tenant_id, user_id, role, status, created_at)
          VALUES (?, ?, 'CUSTOMER', 'active', ?)
          ON CONFLICT(tenant_id, user_id) DO NOTHING
        `).bind(tenantId, user.user_id, now)
      ]);
    }

    await env.DB.prepare('UPDATE users SET email = ?, display_name = ?, phone = ? WHERE user_id = ?')
      .bind(claims.email.toLowerCase(), fullName, phone, user.user_id).run();

    const membership = await env.DB.prepare(`
      SELECT tm.tenant_id, tm.role, t.name, t.tenant_type
      FROM tenant_memberships tm
      JOIN tenants t ON t.tenant_id = tm.tenant_id
      WHERE tm.user_id = ? AND tm.role = 'CUSTOMER'
        AND tm.status = 'active' AND t.status = 'active'
    `).bind(user.user_id).first<{ tenant_id: string; role: string; name: string; tenant_type: string }>();
    if (!membership) {
      return json({ success: false, error: 'Your customer account could not be activated. Please contact HYNOVA support.' }, 409);
    }

    const session = await createSession(env, user.user_id, membership.tenant_id);
    return json({
      success: true,
      registered: true,
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
      user: { userId: user.user_id, email: claims.email.toLowerCase(), displayName: fullName },
      tenant: { tenant_id: membership.tenant_id, name: membership.name, tenant_type: membership.tenant_type, role: membership.role },
      memberships: await getMemberships(env, user.user_id),
      platformAdmin: getPlatformAdminUids(env).has(claims.sub)
    }, 201);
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
    if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) {
      return json({ success: false, error: 'Organization owner or administrator access required.' }, 403);
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = typeof body.role === 'string' ? body.role.toUpperCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !['ADMIN', 'SALES', 'TECHNICIAN', 'SUPPLIER', 'PARTNER', 'DISPATCH', 'OPERATIONS', 'FINANCE'].includes(role)) {
      return json({ success: false, error: 'Provide a valid email and an allowed organization role.' }, 400);
    }
    const inviteToken = randomHex(32);
    const inviteId = `inv_${randomHex(16)}`;
    const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
    await env.DB.prepare(`
      INSERT INTO organization_invites
        (invite_id, tenant_id, email, role, token_hash, invited_by, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(inviteId, tenantId, email, role, await sha256(inviteToken), auth.user.user_id, expiresAt, new Date().toISOString()).run();
    return json({ success: true, inviteId, inviteToken, expiresAt });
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
    if (invite.role === 'TECHNICIAN') {
      const approvedApplication = await env.DB.prepare(
        "SELECT application_ref FROM technician_applications WHERE lower(email) = ? AND status = 'APPROVED' ORDER BY updated_at DESC LIMIT 1"
      ).bind(claims.email.toLowerCase()).first<{ application_ref: string }>();
      if (!approvedApplication) {
        return json({ success: false, error: 'Technician access requires an approved HYNOVA technician application.' }, 403);
      }
    }
    const user = await findUserByFirebaseUid(env, claims);
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO tenant_memberships (tenant_id, user_id, role, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(tenant_id, user_id) DO UPDATE SET role = excluded.role, status = 'active'
      `).bind(invite.tenant_id, user.user_id, invite.role, new Date().toISOString()),
      env.DB.prepare('UPDATE organization_invites SET accepted_at = ? WHERE invite_id = ? AND accepted_at IS NULL')
        .bind(new Date().toISOString(), invite.invite_id)
    ]);
    return json({ success: true, tenantId: invite.tenant_id, role: invite.role });
  }
  const pricingSettingsPath = path === '/api/operations/technician-pricing-settings';
  if ((method === 'GET' || method === 'PUT') && pricingSettingsPath) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const roles = ['OWNER','ADMIN','OPERATIONS','EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !roles.includes(auth.role || ''))) {
      return json({ success: false, error: 'Pricing configuration is restricted to authorized HYNOVA administrators.' }, 403);
    }
    if (method === 'GET') {
      const settings = await env.DB.prepare('SELECT associate_hourly_kes, professional_hourly_kes, specialist_hourly_kes, platform_markup_bps, minimum_platform_fee_kes FROM technician_compensation_settings WHERE settings_id = 1').first();
      return settings ? json({ success: true, settings }) : json({ success: false, error: 'Compensation settings are not initialized. Apply migration 0005.' }, 503);
    }
    const values = [body.associateHourlyKes, body.professionalHourlyKes, body.specialistHourlyKes, body.platformMarkupBps, body.minimumPlatformFeeKes];
    if (values.some(v => !Number.isInteger(v) || Number(v) < 0) || Number(body.platformMarkupBps) > 10000
      || Number(body.associateHourlyKes) > 100000 || Number(body.professionalHourlyKes) > 100000 || Number(body.specialistHourlyKes) > 100000
      || Number(body.minimumPlatformFeeKes) > 1000000) return json({ success: false, error: 'Enter valid non-negative whole-number pricing settings.' }, 400);
    await env.DB.prepare(`UPDATE technician_compensation_settings SET associate_hourly_kes = ?, professional_hourly_kes = ?, specialist_hourly_kes = ?, platform_markup_bps = ?, minimum_platform_fee_kes = ?, updated_at = ?, updated_by = ? WHERE settings_id = 1`)
      .bind(...values, new Date().toISOString(), auth.user.user_id).run();
    return json({ success: true });
  }
  if (method === 'POST' && path === '/api/operations/technician-calculations') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const roles = ['OWNER','ADMIN','OPERATIONS','EXECUTIVE','FINANCE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !roles.includes(auth.role || ''))) {
      return json({ success: false, error: 'Technician pricing is restricted to authorized HYNOVA staff.' }, 403);
    }
    const projectRef = typeof body.projectRef === 'string' ? body.projectRef.trim() : '';
    const customerRef = typeof body.customerRef === 'string' ? body.customerRef.trim() : '';
    const service = typeof body.serviceCategory === 'string' ? body.serviceCategory.trim() : '';
    const description = typeof body.projectDescription === 'string' ? body.projectDescription.trim() : '';
    const technician = typeof body.technicianName === 'string' ? body.technicianName.trim() : '';
    const level = typeof body.technicianLevel === 'string' ? body.technicianLevel : '';
    const settings = await env.DB.prepare('SELECT associate_hourly_kes, professional_hourly_kes, specialist_hourly_kes, platform_markup_bps, minimum_platform_fee_kes FROM technician_compensation_settings WHERE settings_id = 1').first<any>();
    if (!settings) return json({ success: false, error: 'Apply migration 0005 before saving calculations.' }, 503);
    const rateByLevel: Record<string,number> = {ASSOCIATE:settings.associate_hourly_kes,PROFESSIONAL:settings.professional_hourly_kes,SPECIALIST:settings.specialist_hourly_kes};
    const rate = body.hourlyRateOverride === undefined ? rateByLevel[level] : Number(body.hourlyRateOverride);
    const hours = Number(body.approvedHours), extra = Number(body.additionalApprovedHours || 0);
    const extraReason = typeof body.additionalHoursReason === 'string' ? body.additionalHoursReason.trim() : '';
    const overrideReason = typeof body.overrideReason === 'string' ? body.overrideReason.trim() : '';
    const variationApproved = body.customerVariationApproved === true;
    const transport = Number(body.transportKes || 0), materials = Number(body.materialsKes || 0), equipment = Number(body.equipmentKes || 0);
    const other = Number(body.otherExpensesKes || 0), tax = Number(body.taxAmountKes || 0);
    if (!projectRef || projectRef.length > 100 || !service || service.length > 120 || !description || description.length > 2000
      || !technician || technician.length > 160 || !Object.prototype.hasOwnProperty.call(rateByLevel, level) || !Number.isFinite(rate) || rate < 0 || rate > 100000
      || !Number.isFinite(hours) || hours <= 0 || hours > 1000 || !Number.isFinite(extra) || extra < 0 || extra > 1000
      || [transport,materials,equipment,other,tax].some(v => !Number.isFinite(v) || v < 0 || v > 100000000)
      || (body.hourlyRateOverride !== undefined && overrideReason.length < 5)
      || (extra > 0 && (!variationApproved || extraReason.length < 5))) {
      return json({ success: false, error: 'Check project details, approved hours, compensation level and expense amounts. Rate overrides require a reason.' }, 400);
    }
    const labour = Math.round(rate * (hours + extra));
    const fee = Math.max(Math.round(labour * settings.platform_markup_bps / 10000), settings.minimum_platform_fee_kes);
    const customerTotal = labour + fee + transport + materials + equipment + other + tax;
    const id = `tcalc_${randomHex(16)}`, now = new Date().toISOString();
    await env.DB.prepare(`INSERT INTO technician_project_calculations
      (calculation_id, project_ref, customer_ref, service_category, project_description, technician_name, technician_level, hourly_rate_kes, approved_hours, additional_approved_hours, technician_labour_kes, platform_fee_kes, transport_kes, materials_kes, equipment_kes, other_expenses_kes, tax_amount_kes, customer_total_kes, technician_payout_kes, platform_revenue_kes, created_by, created_at, rate_override_reason, additional_hours_reason, customer_variation_approved)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, projectRef, customerRef || null, service, description, technician, level, rate, hours, extra, labour, fee, transport, materials, equipment, other, tax, customerTotal, labour, fee, auth.user.user_id, now,
        body.hourlyRateOverride !== undefined ? overrideReason : null, extra > 0 ? extraReason : null, variationApproved ? 1 : 0).run();
    return json({ success: true, calculation: { calculationId:id, projectRef, technicianLevel:level, hourlyRateKes:rate, approvedHours:hours, additionalApprovedHours:extra, technicianLabourKes:labour, platformFeeKes:fee, transportKes:transport, materialsKes:materials, equipmentKes:equipment, otherExpensesKes:other, taxAmountKes:tax, customerTotalKes:customerTotal, technicianPayoutKes:labour, platformRevenueKes:fee } }, 201);
  }
  const publicQuoteMatch = path.match(new RegExp("^/api/public/quotes/([^/]+)$"));
  const publicQuoteAcceptMatch = path.match(new RegExp("^/api/public/quotes/([^/]+)/accept$"));
  const publicCompletionMatch = path.match(new RegExp("^/api/public/completions/([^/]+)$"));
  const publicCompletionConfirmMatch = path.match(new RegExp("^/api/public/completions/([^/]+)/confirm$"));
  const publicQuotePageMatch = path.match(new RegExp("^/q/([^/]+)$"));
  const publicCompletionPageMatch = path.match(new RegExp("^/c/([^/]+)$"));
  if ((method === 'GET' && publicQuoteMatch) || (method === 'GET' && publicCompletionMatch)) {
    const isQuote = Boolean(publicQuoteMatch);
    const token = decodeURIComponent((publicQuoteMatch || publicCompletionMatch)![1]);
    const tokenHash = await sha256(token);
    const row = isQuote
      ? await env.DB.prepare(`SELECT quote_ref, lead_ref, customer_name, customer_email, customer_phone, requested_service, project_scope, hardware_subtotal_kes, labour_kes, vat_kes, grand_total_kes, status, quote_token_expires_at FROM project_workflows WHERE quote_token_hash = ?`).bind(tokenHash).first<any>()
      : await env.DB.prepare(`SELECT quote_ref, customer_name, requested_service, project_scope, completion_notes, evidence_json, status, completion_token_expires_at FROM project_workflows WHERE completion_token_hash = ?`).bind(tokenHash).first<any>();
    const expiry = isQuote ? row?.quote_token_expires_at : row?.completion_token_expires_at;
    if (!row || !expiry || expiry < Date.now() || (isQuote && row.status !== 'QUOTE_APPROVED') || (!isQuote && row.status !== 'AWAITING_CUSTOMER_CONFIRMATION')) {
      return json({ success: false, error: 'This HYNOVA link is invalid, expired or no longer active.' }, 404);
    }
    if (isQuote) return json({ success: true, quote: row });
    return json({ success: true, completion: { ...row, evidence: JSON.parse(row.evidence_json || '[]') } });
  }
  if (method === 'POST' && publicQuoteAcceptMatch) {
    const tokenHash = await sha256(decodeURIComponent(publicQuoteAcceptMatch[1]));
    const now = new Date().toISOString();
    const row = await env.DB.prepare(`SELECT workflow_id, status, quote_token_expires_at FROM project_workflows WHERE quote_token_hash = ?`).bind(tokenHash).first<any>();
    if (!row || !isAllowedProjectWorkflowTransition(row.status, 'CUSTOMER_ACCEPTED') || row.quote_token_expires_at < Date.now()) return json({ success: false, error: 'This quotation cannot be accepted. Ask HYNOVA for a current link.' }, 409);
    const updated = await env.DB.prepare(`UPDATE project_workflows SET status = 'CUSTOMER_ACCEPTED', customer_accepted_at = ?, updated_at = ? WHERE workflow_id = ? AND status = 'QUOTE_APPROVED'`)
      .bind(now, now, row.workflow_id).run();
    if (!updated.meta.changes) return json({ success: false, error: 'This quotation has already been actioned.' }, 409);
    await env.DB.prepare("UPDATE quotes SET status='Accepted' WHERE quote_ref=(SELECT quote_ref FROM project_workflows WHERE workflow_id=?)").bind(row.workflow_id).run();
    await env.DB.prepare(`INSERT INTO project_workflow_events (event_id, workflow_id, event_type, actor_user_id, details_json, created_at) VALUES (?, ?, 'CUSTOMER_ACCEPTED_QUOTE', NULL, '{}', ?)`)
      .bind(`evt_${randomHex(16)}`, row.workflow_id, now).run();
    return json({ success: true, status: 'CUSTOMER_ACCEPTED' });
  }
  if (method === 'POST' && publicCompletionConfirmMatch) {
    const tokenHash = await sha256(decodeURIComponent(publicCompletionConfirmMatch[1]));
    const now = new Date().toISOString();
    const row = await env.DB.prepare(`SELECT workflow_id, quote_ref, requested_service, project_scope, grand_total_kes, technician_name, status, completion_token_expires_at, hourly_rate_kes, approved_hours, technician_level, created_by FROM project_workflows WHERE completion_token_hash = ?`).bind(tokenHash).first<any>();
    if (!row || !isAllowedProjectWorkflowTransition(row.status, 'COMPLETED') || row.completion_token_expires_at < Date.now()) return json({ success: false, error: 'This completion confirmation link is invalid or expired.' }, 409);
    const settings = await env.DB.prepare('SELECT platform_markup_bps, minimum_platform_fee_kes FROM technician_compensation_settings WHERE settings_id = 1').first<any>();
    if (!settings) return json({ success: false, error: 'Technician compensation settings are not initialized.' }, 503);
    const totals = calculateTechnicianProjectPricing({
      hourlyRateKes: Number(row.hourly_rate_kes), approvedHours: Number(row.approved_hours),
      platformMarkupBps: Number(settings.platform_markup_bps), minimumPlatformFeeKes: Number(settings.minimum_platform_fee_kes)
    });
    const payoutCalculationId = `tcalc_${randomHex(16)}`;
    const results = await env.DB.batch([
      env.DB.prepare(`UPDATE project_workflows SET status = 'COMPLETED', customer_confirmed_at = ?, technician_payout_kes = ?, platform_fee_kes = ?, payout_status = 'CALCULATED_PENDING_FINANCE', updated_at = ? WHERE workflow_id = ? AND status = 'AWAITING_CUSTOMER_CONFIRMATION'`)
        .bind(now, totals.technicianPayoutKes, totals.platformFeeKes, now, row.workflow_id),
      env.DB.prepare(`INSERT INTO technician_project_calculations
        (calculation_id, project_ref, customer_ref, service_category, project_description, technician_name, technician_level, hourly_rate_kes, approved_hours, additional_approved_hours, technician_labour_kes, platform_fee_kes, transport_kes, materials_kes, equipment_kes, other_expenses_kes, tax_amount_kes, customer_total_kes, technician_payout_kes, platform_revenue_kes, created_by, created_at, customer_variation_approved)
        SELECT ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, 0
        WHERE EXISTS (SELECT 1 FROM project_workflows WHERE workflow_id = ? AND status = 'COMPLETED' AND customer_confirmed_at = ?)`)
        .bind(payoutCalculationId, row.quote_ref, row.requested_service, row.project_scope, row.technician_name, row.technician_level, Number(row.hourly_rate_kes), Number(row.approved_hours), totals.technicianLabourKes, totals.platformFeeKes, Number(row.grand_total_kes), totals.technicianPayoutKes, totals.platformRevenueKes, row.created_by, now, row.workflow_id, now),
      env.DB.prepare(`INSERT INTO project_workflow_events (event_id, workflow_id, event_type, actor_user_id, details_json, created_at)
        SELECT ?, ?, 'CUSTOMER_CONFIRMED_COMPLETION', NULL, ?, ?
        WHERE EXISTS (SELECT 1 FROM project_workflows WHERE workflow_id = ? AND status = 'COMPLETED' AND customer_confirmed_at = ?)`)
        .bind(`evt_${randomHex(16)}`, row.workflow_id, JSON.stringify({ technicianPayoutKes: totals.technicianPayoutKes, platformFeeKes: totals.platformFeeKes, payoutStatus: 'CALCULATED_PENDING_FINANCE', calculationId: payoutCalculationId }), now, row.workflow_id, now)
    ]);
    if (!results[0].meta.changes) return json({ success: false, error: 'Completion has already been confirmed.' }, 409);
    return json({ success: true, status: 'COMPLETED', payout: { technicianPayoutKes: totals.technicianPayoutKes, platformFeeKes: totals.platformFeeKes, payoutStatus: 'CALCULATED_PENDING_FINANCE' } });
  }
  if (method === 'GET' && publicQuotePageMatch) {
    const token = decodeURIComponent(publicQuotePageMatch[1]);
    const tokenHash = await sha256(token);
    const quote = await env.DB.prepare(`SELECT quote_ref, customer_name, requested_service, project_scope, hardware_subtotal_kes, labour_kes, vat_kes, grand_total_kes, status, quote_token_expires_at FROM project_workflows WHERE quote_token_hash = ?`).bind(tokenHash).first<any>();
    if (!quote || quote.status !== 'QUOTE_APPROVED' || quote.quote_token_expires_at < Date.now()) return new Response('This HYNOVA quotation link is invalid or expired.', { status: 404 });
    const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>HYNOVA quotation</title><style>body{font:16px Arial,sans-serif;background:#faf8f8;color:#211b1c;margin:0;padding:24px}.card{max-width:680px;margin:24px auto;background:white;border:1px solid #eee;padding:28px;border-radius:18px}h1{color:#b51e25}button{background:#b51e25;color:white;border:0;border-radius:10px;padding:14px 20px;font-weight:bold}pre{white-space:pre-wrap;font:inherit;line-height:1.5}.total{font-size:22px;font-weight:bold;border-top:1px solid #ddd;padding-top:14px}</style></head><body><main class="card"><h1>HYNOVA Enterprises</h1><h2>Quotation ${escapeHtml(quote.quote_ref)}</h2><p>Hello ${escapeHtml(quote.customer_name)},</p><p><b>Service:</b> ${escapeHtml(quote.requested_service)}</p><h3>Approved scope</h3><pre>${escapeHtml(quote.project_scope)}</pre><p>Package / equipment and materials: KES ${Number(quote.hardware_subtotal_kes).toLocaleString('en-KE')}</p><p>Labour and installation: KES ${Number(quote.labour_kes).toLocaleString('en-KE')}</p><p>VAT (16%): KES ${Number(quote.vat_kes).toLocaleString('en-KE')}</p><p class="total">Total: KES ${Number(quote.grand_total_kes).toLocaleString('en-KE')}</p><p>This quotation is subject to the approved scope and site conditions.</p><button id="accept">Accept quotation</button><p id="result" role="status"></p></main><script>document.getElementById('accept').addEventListener('click',async()=>{const b=document.getElementById('accept'),r=document.getElementById('result');b.disabled=true;b.textContent='Submitting…';try{const x=await fetch('/api/public/quotes/${encodeURIComponent(token)}/accept',{method:'POST'});const d=await x.json();if(!x.ok||!d.success)throw new Error(d.error||'Could not accept quotation');r.textContent='Thank you. Your quotation has been accepted. HYNOVA will contact you about scheduling.';b.remove()}catch(e){r.textContent=e.message;b.disabled=false;b.textContent='Accept quotation'}})</script></body></html>`;
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (method === 'GET' && publicCompletionPageMatch) {
    const token = decodeURIComponent(publicCompletionPageMatch[1]);
    const tokenHash = await sha256(token);
    const completion = await env.DB.prepare(`SELECT quote_ref, customer_name, requested_service, completion_notes, evidence_json, status, completion_token_expires_at FROM project_workflows WHERE completion_token_hash = ?`).bind(tokenHash).first<any>();
    if (!completion || completion.status !== 'AWAITING_CUSTOMER_CONFIRMATION' || completion.completion_token_expires_at < Date.now()) return new Response('This HYNOVA completion link is invalid or expired.', { status: 404 });
    const evidence = JSON.parse(completion.evidence_json || '[]') as Array<{type:string;url:string;description:string}>;
    const evidenceHtml = evidence.map((item) => `<li><a href="${escapeHtml(item.url)}" rel="noopener noreferrer">${escapeHtml(item.description || item.type)}</a></li>`).join('');
    const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>HYNOVA completion confirmation</title><style>body{font:16px Arial,sans-serif;background:#faf8f8;color:#211b1c;margin:0;padding:24px}.card{max-width:680px;margin:24px auto;background:white;border:1px solid #eee;padding:28px;border-radius:18px}h1{color:#b51e25}button{background:#b51e25;color:white;border:0;border-radius:10px;padding:14px 20px;font-weight:bold}li{margin:8px 0}</style></head><body><main class="card"><h1>HYNOVA Enterprises</h1><h2>Completion confirmation — ${escapeHtml(completion.quote_ref)}</h2><p>Hello ${escapeHtml(completion.customer_name)},</p><p>Service: ${escapeHtml(completion.requested_service)}</p><h3>Technician completion notes</h3><p>${escapeHtml(completion.completion_notes)}</p><h3>Evidence supplied</h3><ul>${evidenceHtml}</ul><p>Please confirm only if the work has been completed to your satisfaction.</p><button id="confirm">Confirm completed work</button><p id="result" role="status"></p></main><script>document.getElementById('confirm').addEventListener('click',async()=>{const b=document.getElementById('confirm'),r=document.getElementById('result');b.disabled=true;b.textContent='Submitting…';try{const x=await fetch('/api/public/completions/${encodeURIComponent(token)}/confirm',{method:'POST'});const d=await x.json();if(!x.ok||!d.success)throw new Error(d.error||'Could not confirm completion');r.textContent='Thank you. HYNOVA has recorded your confirmation.';b.remove()}catch(e){r.textContent=e.message;b.disabled=false;b.textContent='Confirm completed work'}})</script></body></html>`;
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  const workflowIdMatch = path.match(new RegExp("^/api/operations/project-workflows/([^/]+)(?:/(approve|assign|start|complete|quote\\.pdf))?$"));
  if (method === 'GET' && path === '/api/operations/project-workflows') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const roles = ['OWNER','ADMIN','SALES','OPERATIONS','DISPATCH','EXECUTIVE','FINANCE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !roles.includes(auth.role || ''))) return json({ success:false,error:'Project workflow access is restricted to authorized HYNOVA staff.' },403);
    const rows = await env.DB.prepare('SELECT workflow_id, lead_ref, quote_ref, customer_name, customer_phone, customer_email, requested_service, county, town, project_scope, hardware_subtotal_kes, labour_kes, vat_kes, grand_total_kes, status, technician_ref, technician_name, technician_level, approved_hours, completion_notes, evidence_json, technician_payout_kes, platform_fee_kes, payout_status, created_at, updated_at FROM project_workflows WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100')
      .bind(env.PLATFORM_ORGANIZATION_ID || auth.tenantId).all<any>();
    return json({success:true,workflows:rows.results.map((row)=>({...row,evidence:JSON.parse(row.evidence_json||'[]')}))});
  }
  if (method === 'GET' && path === '/api/operations/technicians') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const roles = ['OWNER','ADMIN','OPERATIONS','DISPATCH','EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !roles.includes(auth.role || ''))) return json({success:false,error:'Technician directory access is restricted to HYNOVA operations.'},403);
    const rows = await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection = 'technicians' AND (tenant_id = ? OR organization_id = ?) ORDER BY created_at DESC LIMIT 200")
      .bind(env.PLATFORM_ORGANIZATION_ID || auth.tenantId, env.PLATFORM_ORGANIZATION_ID || auth.tenantId).all<{data_json:string}>();
    const technicians = rows.results.map((row)=>JSON.parse(row.data_json)).filter((tech:any)=>tech.status==='Active' && tech.technicianId && tech.fullName);
    return json({success:true,technicians});
  }
  if (method === 'POST' && path === '/api/operations/project-workflows') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const roles = ['OWNER','ADMIN','SALES','OPERATIONS','EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !roles.includes(auth.role || ''))) return json({success:false,error:'Only authorized HYNOVA staff can prepare a quotation.'},403);
    const leadRef = typeof body.leadRef === 'string' ? body.leadRef.trim() : '';
    const scope = typeof body.projectScope === 'string' ? body.projectScope.trim() : '';
    const hardware = Number(body.hardwareSubtotalKes), labour = Number(body.labourKes);
    if (!leadRef || !scope || scope.length > 4000 || !Number.isSafeInteger(hardware) || hardware < 0 || !Number.isSafeInteger(labour) || labour < 0 || hardware + labour <= 0) return json({success:false,error:'Select an enquiry, enter the approved project scope and valid equipment/labour amounts.'},400);
    const orgId = env.PLATFORM_ORGANIZATION_ID || auth.tenantId;
    const tenantId = auth.tenantId || orgId;
    if (!tenantId || !orgId) return json({success:false,error:'HYNOVA organization is not configured for this Preview.'},503);
    const lead = await env.DB.prepare('SELECT lead_ref, customer_name, customer_phone, customer_email, requested_service, customer_request, county, town FROM lead_enquiries WHERE lead_ref = ? AND organization_id = ?')
      .bind(leadRef,orgId).first<any>();
    if (!lead) return json({success:false,error:'Enquiry not found in the HYNOVA organization.'},404);
    const subtotal = hardware + labour, vat = Math.round(subtotal * 0.16), total = subtotal + vat;
    const workflowId = `wf_${randomHex(16)}`, quoteRef = createRecordId('HYN-Q'), token = randomHex(32), now = new Date().toISOString();
    const tokenExpiry = Date.now() + 14*24*60*60*1000;
    await env.DB.prepare(`INSERT INTO project_workflows (workflow_id,lead_ref,quote_ref,organization_id,customer_name,customer_phone,customer_email,requested_service,customer_request,county,town,project_scope,hardware_subtotal_kes,labour_kes,vat_kes,grand_total_kes,status,quote_token_hash,quote_token_expires_at,created_by,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'QUOTE_DRAFT',?,?,?,?,?)`)
      .bind(workflowId,leadRef,quoteRef,orgId,lead.customer_name,lead.customer_phone,lead.customer_email,lead.requested_service,lead.customer_request,lead.county,lead.town,scope,hardware,labour,vat,total,await sha256(token),tokenExpiry,auth.user.user_id,now,now).run();
    const quoteRecord = { quoteRef, purchaserName: lead.customer_name, quoteDate: now.slice(0,10), salesRep: auth.user.display_name || auth.user.email || 'HYNOVA', projectScope: scope, validity: '14 Days', terms: 'Final scope is subject to site conditions and written approval.', hardwareSubtotalKES: hardware, labourKES: labour, vatKES: vat, grandTotalKES: total, status: 'Draft' };
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO quotes (quote_ref,tenant_id,organization_id,user_id,purchaser_name,project_scope,hardware_subtotal_kes,labour_kes,vat_kes,grand_total_kes,status,created_at,raw_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(quoteRef,tenantId,orgId,auth.user.user_id,lead.customer_name,scope,hardware,labour,vat,total,'Draft',now,JSON.stringify(quoteRecord)),
      env.DB.prepare(`INSERT INTO tenant_records (tenant_id,organization_id,collection,record_id,data_json,created_at,updated_at) VALUES (?,?, 'quotes', ?, ?, ?, ?)`)
        .bind(tenantId,orgId,quoteRef,JSON.stringify(quoteRecord),now,now)
    ]);
    await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,'QUOTE_DRAFTED',?,?,?)")
      .bind(`evt_${randomHex(16)}`,workflowId,auth.user.user_id,JSON.stringify({quoteRef,leadRef,hardwareSubtotalKes:hardware,labourKes:labour,vatKes:vat,totalKes:total}),now).run();
    const quoteStatusTransition = await transitionLeadStatus(env, {
      leadRef, organizationId: orgId, newStatus: 'Quote Prepared', actorUserId: auth.user.user_id,
      idempotencyKey: `quote-prepared-${workflowId}`
    });
    if (quoteStatusTransition.outcome === 'conflict') console.error('Quote was created but lead status transition conflicted:', quoteStatusTransition.error);
    return json({success:true,workflow:{workflowId,leadRef,quoteRef,status:'QUOTE_DRAFT',hardwareSubtotalKes:hardware,labourKes:labour,vatKes:vat,grandTotalKes:total}},201);
  }
  if (workflowIdMatch && method === 'GET' && workflowIdMatch[2] === 'quote.pdf') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const roles = ['OWNER','ADMIN','SALES','OPERATIONS','EXECUTIVE','FINANCE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !roles.includes(auth.role || ''))) return json({success:false,error:'Quotation access is restricted to authorized HYNOVA staff.'},403);
    const row = await env.DB.prepare('SELECT * FROM project_workflows WHERE workflow_id = ? AND organization_id = ?')
      .bind(decodeURIComponent(workflowIdMatch[1]),env.PLATFORM_ORGANIZATION_ID || auth.tenantId).first<any>();
    if (!row) return json({success:false,error:'Project workflow not found.'},404);
    return new Response(buildWorkflowQuotePdf(row),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${row.quote_ref}.pdf"`,'Cache-Control':'no-store'}});
  }
  if (workflowIdMatch && method === 'POST' && ['approve','assign','start','complete'].includes(workflowIdMatch[2] || '')) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const action = workflowIdMatch[2];
    const rolesByAction:Record<string,string[]> = {approve:['OWNER','ADMIN','SALES','OPERATIONS','EXECUTIVE'],assign:['OWNER','ADMIN','OPERATIONS','DISPATCH','EXECUTIVE'],start:['OWNER','ADMIN','OPERATIONS','DISPATCH','EXECUTIVE'],complete:['OWNER','ADMIN','OPERATIONS','DISPATCH','EXECUTIVE']};
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !rolesByAction[action].includes(auth.role || ''))) return json({success:false,error:'You are not authorized to perform this project action.'},403);
    const id = decodeURIComponent(workflowIdMatch[1]), now = new Date().toISOString(), orgId = env.PLATFORM_ORGANIZATION_ID || auth.tenantId;
    const workflow = await env.DB.prepare('SELECT * FROM project_workflows WHERE workflow_id = ? AND organization_id = ?').bind(id,orgId).first<any>();
    if (!workflow) return json({success:false,error:'Project workflow not found.'},404);
    if (action === 'approve') {
      if (!isAllowedProjectWorkflowTransition(workflow.status, 'QUOTE_APPROVED')) return json({success:false,error:'Only a draft quotation can be approved.'},409);
      const quoteToken = randomHex(32), quoteTokenHash = await sha256(quoteToken), quoteExpiry = Date.now()+14*24*60*60*1000;
      await env.DB.prepare("UPDATE project_workflows SET status='QUOTE_APPROVED',quote_token_hash=?,quote_token_expires_at=?,quote_approved_by=?,quote_approved_at=?,updated_at=? WHERE workflow_id=? AND status='QUOTE_DRAFT'")
        .bind(quoteTokenHash,quoteExpiry,auth.user.user_id,now,now,id).run();
      await env.DB.prepare("UPDATE quotes SET status='Active Quote' WHERE quote_ref=?").bind(workflow.quote_ref).run();
      await env.DB.prepare("UPDATE tenant_records SET data_json=json_set(data_json,'$.status','Active Quote'),updated_at=? WHERE collection='quotes' AND record_id=? AND organization_id=?")
        .bind(now,workflow.quote_ref,orgId).run();
      await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,'QUOTE_APPROVED',?,?,?)")
        .bind(`evt_${randomHex(16)}`,id,auth.user.user_id,JSON.stringify({quoteRef:workflow.quote_ref}),now).run();
      return json({success:true,status:'QUOTE_APPROVED',quoteRef:workflow.quote_ref,customerQuoteUrl:`${new URL(request.url).origin}/q/${quoteToken}`});
    }
    if (action === 'assign') {
      if (!isAllowedProjectWorkflowTransition(workflow.status, 'TECHNICIAN_ASSIGNED')) return json({success:false,error:'Customer acceptance is required before technician assignment.'},409);
      const technicianRef = typeof body.technicianRef === 'string' ? body.technicianRef.trim() : '';
      const level = typeof body.technicianLevel === 'string' ? body.technicianLevel : '';
      const hours = Number(body.approvedHours);
      if (!technicianRef || !['ASSOCIATE','PROFESSIONAL','SPECIALIST'].includes(level) || !Number.isFinite(hours) || hours <= 0 || hours > 1000) return json({success:false,error:'Choose an active technician, level and approved estimated hours.'},400);
      const techRows = await env.DB.prepare("SELECT data_json FROM tenant_records WHERE collection='technicians' AND record_id=? AND (tenant_id=? OR organization_id=?)")
        .bind(technicianRef,orgId,orgId).all<{data_json:string}>();
      const tech = techRows.results[0] ? JSON.parse(techRows.results[0].data_json) : null;
      if (!tech || tech.status !== 'Active') return json({success:false,error:'The selected technician is not active in HYNOVA records.'},404);
      const settings = await env.DB.prepare('SELECT associate_hourly_kes,professional_hourly_kes,specialist_hourly_kes FROM technician_compensation_settings WHERE settings_id=1').first<any>();
      if (!settings) return json({success:false,error:'Technician compensation settings are not initialized.'},503);
      const rate = Number(level==='ASSOCIATE'?settings.associate_hourly_kes:level==='SPECIALIST'?settings.specialist_hourly_kes:settings.professional_hourly_kes);
      await env.DB.prepare("UPDATE project_workflows SET status='TECHNICIAN_ASSIGNED',technician_ref=?,technician_name=?,technician_level=?,hourly_rate_kes=?,approved_hours=?,assigned_at=?,updated_at=? WHERE workflow_id=? AND status='CUSTOMER_ACCEPTED'")
        .bind(technicianRef,tech.fullName,level,rate,hours,now,now,id).run();
      await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,'TECHNICIAN_ASSIGNED',?,?,?)")
        .bind(`evt_${randomHex(16)}`,id,auth.user.user_id,JSON.stringify({technicianRef,technicianName:tech.fullName,technicianLevel:level,approvedHours:hours}),now).run();
      return json({success:true,status:'TECHNICIAN_ASSIGNED',technicianName:tech.fullName,approvedHours:hours});
    }
    if (action === 'start') {
      if (!isAllowedProjectWorkflowTransition(workflow.status, 'IN_PROGRESS')) return json({success:false,error:'Assign a technician before starting work.'},409);
      await env.DB.prepare("UPDATE project_workflows SET status='IN_PROGRESS',started_at=?,updated_at=? WHERE workflow_id=? AND status='TECHNICIAN_ASSIGNED'")
        .bind(now,now,id).run();
      await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,'WORK_STARTED',?,'{}',?)")
        .bind(`evt_${randomHex(16)}`,id,auth.user.user_id,now).run();
      return json({success:true,status:'IN_PROGRESS'});
    }
    const notes = typeof body.completionNotes === 'string' ? body.completionNotes.trim() : '';
    const evidence = Array.isArray(body.evidence) ? body.evidence : [];
    const safeEvidence = evidence.filter((item:any)=>item && ['photo','video','document'].includes(item.type) && typeof item.url==='string' && item.url.length<=1000 && /^https:\/\//i.test(item.url) && typeof item.description==='string').slice(0,12);
    if (!isAllowedProjectWorkflowTransition(workflow.status, 'AWAITING_CUSTOMER_CONFIRMATION') || notes.length < 10 || safeEvidence.length < 1) return json({success:false,error:'Work must be in progress. Add completion notes and at least one HTTPS evidence link.'},409);
    const completionToken = randomHex(32), completionHash = await sha256(completionToken), expiry = Date.now()+14*24*60*60*1000;
    await env.DB.prepare("UPDATE project_workflows SET status='AWAITING_CUSTOMER_CONFIRMATION',completion_notes=?,evidence_json=?,completion_token_hash=?,completion_token_expires_at=?,updated_at=? WHERE workflow_id=? AND status='IN_PROGRESS'")
      .bind(notes,JSON.stringify(safeEvidence),completionHash,expiry,now,id).run();
    await env.DB.prepare("INSERT INTO project_workflow_events (event_id,workflow_id,event_type,actor_user_id,details_json,created_at) VALUES (?,?,'WORK_SUBMITTED_FOR_CUSTOMER_CONFIRMATION',?,?,?)")
      .bind(`evt_${randomHex(16)}`,id,auth.user.user_id,JSON.stringify({evidenceCount:safeEvidence.length}),now).run();
    return json({success:true,status:'AWAITING_CUSTOMER_CONFIRMATION',customerCompletionUrl:`${new URL(request.url).origin}/c/${completionToken}`});
  }

  const technicianOnboardMatch = path.match(new RegExp("^/api/operations/technician-applications/([^/]+)/onboard$"));
  if (method === 'POST' && technicianOnboardMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER','ADMIN','OPERATIONS','EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !allowedRoles.includes(auth.role || ''))) return json({success:false,error:'Technician onboarding is restricted to authorized HYNOVA operations staff.'},403);
    const applicationRef = decodeURIComponent(technicianOnboardMatch[1]);
    const application = await env.DB.prepare("SELECT application_ref,full_name,phone,email,county,town,specialties_json,status FROM technician_applications WHERE application_ref=?").bind(applicationRef).first<any>();
    if (!application) return json({success:false,error:'HYNOVA Technician Application not found.'},404);
    if (application.status !== 'APPROVED') return json({success:false,error:'Approve the technician application before onboarding.'},409);
    const existingRows = await env.DB.prepare("SELECT record_id,data_json FROM tenant_records WHERE collection='technicians' AND organization_id=?").bind(env.PLATFORM_ORGANIZATION_ID || auth.tenantId).all<any>();
    const existing = existingRows.results.find((row:any)=>{try{return JSON.parse(row.data_json).applicationRef===applicationRef;}catch{return false;}});
    if (existing) return json({success:true,technician:JSON.parse(existing.data_json),alreadyOnboarded:true});
    const tenantId = auth.tenantId || env.PLATFORM_ORGANIZATION_ID;
    if (!tenantId) return json({success:false,error:'HYNOVA organization is not configured for this Preview.'},503);
    const technicianId = createRecordId('HYN-TECH');
    const technician = {technicianId,applicationRef,fullName:application.full_name,phone:application.phone,email:application.email,baseCounty:application.county,town:application.town,specialties:JSON.parse(application.specialties_json||'[]'),status:'Active',availability:'Available',onboardedAt:new Date().toISOString()};
    await saveTenantRecord(env,tenantId,env.PLATFORM_ORGANIZATION_ID || tenantId,'technicians',technicianId,technician);
    return json({success:true,technician},201);
  }

  if (method === 'GET' && path === '/api/public/technician-application-config') {
    return json({ success: true, turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' });
  }
  if (method === 'POST' && path === '/api/technician-applications') {
    const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
    if (honeypot) return json({ success: true, applicationRef: 'received' });
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const county = typeof body.county === 'string' ? body.county.trim() : '';
    const town = typeof body.town === 'string' ? body.town.trim() : '';
    const experience = Number(body.experienceYears);
    const summary = typeof body.experienceSummary === 'string' ? body.experienceSummary.trim() : '';
    const specialties = Array.isArray(body.specialties) ? body.specialties.filter((v): v is string => typeof v === 'string').slice(0, 30) : [];
    if (!fullName || fullName.length > 120 || !/^((\+?254)|0)?[17]\d{8}$/.test(phone.replace(/[\s-]/g, ''))
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160
      || !county || county.length > 100 || !town || town.length > 120
      || !Number.isInteger(experience) || experience < 0 || experience > 60
      || summary.length < 20 || summary.length > 4000 || specialties.length === 0
      || body.privacyConsent !== true || body.termsAccepted !== true) {
      return json({ success: false, error: 'Complete the required fields, select at least one skill, and accept the privacy and professional commitments.' }, 400);
    }
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown';
    const turnstileToken = typeof body.turnstileToken === 'string' ? body.turnstileToken : '';
    if (!await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET_KEY || '', ip)) {
      return json({ success: false, error: 'Security verification failed. Please complete the security check and try again.' }, 400);
    }
    const idType = body.idType === 'PASSPORT' ? 'PASSPORT' : body.idType === 'NATIONAL_ID' ? 'NATIONAL_ID' : '';
    const idCountry = typeof body.idCountry === 'string' ? body.idCountry.trim().toUpperCase() : '';
    const rawIdentity = typeof body.identityNumber === 'string' ? body.identityNumber.trim().toUpperCase().replace(/[\s-]/g, '') : '';
    if (!env.IDENTITY_HASH_KEY || !idType || !idCountry || idCountry.length !== 2
      || (idCountry === 'KE' && idType !== 'NATIONAL_ID') || (idCountry !== 'KE' && idType !== 'PASSPORT')
      || (idType === 'NATIONAL_ID' && !/^\d{7,9}$/.test(rawIdentity))
      || (idType === 'PASSPORT' && !/^[A-Z0-9]{6,12}$/.test(rawIdentity))) {
      return json({ success: false, error: 'Enter a valid identity document type, issuing country and document number.' }, 400);
    }
    const identityHash = await hmacSha256(env.IDENTITY_HASH_KEY, `hynova-technician-identity:v1:${idCountry}:${idType}:${rawIdentity}`);
    const identityLast4 = rawIdentity.slice(-4);
    const emailNormalized = email.trim().toLowerCase();
    const duplicateIdentity = await env.DB.prepare('SELECT application_ref FROM technician_applications WHERE id_hash = ? LIMIT 1')
      .bind(identityHash).first<{ application_ref: string }>();
    const submissionKey = typeof body.submissionKey === 'string' ? body.submissionKey.trim() : '';
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(submissionKey)) {
      return json({ success: false, error: 'Your application session has expired. Please refresh the form and try again.' }, 400);
    }
    const existingSubmission = await env.DB.prepare(`SELECT application_ref, status, notification_status, business_email_status, customer_email_status
      FROM technician_applications WHERE submission_key = ?`).bind(submissionKey).first<any>();
    if (existingSubmission) {
      return json({
        success: true,
        applicationRef: existingSubmission.application_ref,
        status: existingSubmission.status,
        notificationStatus: existingSubmission.notification_status,
        businessEmailStatus: existingSubmission.business_email_status,
        customerEmailStatus: existingSubmission.customer_email_status,
        alreadySubmitted: true,
      }, 200);
    }
    const duplicateEmail = await env.DB.prepare('SELECT application_ref FROM technician_applications WHERE email_normalized = ? LIMIT 1')
      .bind(emailNormalized).first<{ application_ref: string }>();
    if (duplicateEmail) return json({ success: false, error: 'An application already exists for this email address. Use the amendment or support process with your existing application reference.' }, 409);
    const nowMs = Date.now();
    const ipHash = await sha256(`hynova-technician-application-ip:${ip}`);
    const emailHash = await sha256(`hynova-technician-application-email:${emailNormalized}`);
    const phoneHash = await sha256(`hynova-technician-application-phone:${phone.replace(/[\\s-]/g, '')}`);
    const globalDailyLimit = Math.max(50, Math.min(5000, Number(env.TECHNICIAN_APPLICATION_GLOBAL_DAILY_LIMIT || 500)));
    const limits = await Promise.all([
      incrementApplicationLimit(env, `ip-hour:${ipHash}`, nowMs, 60 * 60 * 1000),
      incrementApplicationLimit(env, `ip-day:${ipHash}`, nowMs, 24 * 60 * 60 * 1000),
      incrementApplicationLimit(env, `email-hour:${emailHash}`, nowMs, 60 * 60 * 1000),
      incrementApplicationLimit(env, `phone-hour:${phoneHash}`, nowMs, 60 * 60 * 1000),
      incrementApplicationLimit(env, 'global-day:technician-applications', nowMs, 24 * 60 * 60 * 1000),
    ]);
    if (limits[0] > 10 || limits[1] > 30 || limits[2] > 3 || limits[3] > 3 || limits[4] > globalDailyLimit) {
      return json({ success: false, error: 'Application limit reached. Please try again later.' }, 429);
    }
    const now = new Date().toISOString();
    const applicationId = `hna_${randomHex(16)}`;
    const applicationRef = `HYN-TECH-${new Date().getUTCFullYear()}-${randomHex(4).toUpperCase()}`;
    const safe = {
      preferredName: typeof body.preferredName === 'string' ? body.preferredName.slice(0,120) : '',
      whatsapp: typeof body.whatsapp === 'string' ? body.whatsapp.slice(0,24) : '',
      workLocations: typeof body.workLocations === 'string' ? body.workLocations.slice(0,500) : '',
      experienceYears: experience, specialties, otherSkills: typeof body.otherSkills === 'string' ? body.otherSkills.slice(0,1000) : '',
      systemsKnowledge: typeof body.systemsKnowledge === 'string' ? body.systemsKnowledge.slice(0,3000) : '',
      qualifications: typeof body.qualifications === 'string' ? body.qualifications.slice(0,3000) : '',
      trainingInstitutions: typeof body.trainingInstitutions === 'string' ? body.trainingInstitutions.slice(0,1000) : '',
      references: typeof body.references === 'string' ? body.references.slice(0,2000) : '',
      experienceSummary: summary, availability: typeof body.availability === 'string' ? body.availability.slice(0,500) : '',
      workingHours: typeof body.workingHours === 'string' ? body.workingHours.slice(0,200) : '',
      engagement: typeof body.engagement === 'string' ? body.engagement.slice(0,40) : '',
      emergency: body.emergency === true, travel: body.travel === true,
      typicalCharge: typeof body.typicalCharge === 'string' ? body.typicalCharge.slice(0,200) : '',
      chargeBasis: typeof body.chargeBasis === 'string' ? body.chargeBasis.slice(0,40) : '',
      typicalHours: typeof body.typicalHours === 'string' ? body.typicalHours.slice(0,100) : '',
      transport: typeof body.transport === 'string' ? body.transport.slice(0,200) : '',
      materials: typeof body.materials === 'string' ? body.materials.slice(0,200) : '',
      preferredHourlyRate: typeof body.preferredHourlyRate === 'string' ? body.preferredHourlyRate.slice(0,100) : '',
      projectPayment: body.projectPayment === true,
      paymentMethod: typeof body.paymentMethod === 'string' ? body.paymentMethod.slice(0,40) : '',
      privacyConsent: true, termsAccepted: true
    };
    try {
      await env.DB.prepare(`INSERT INTO technician_applications
        (application_id, application_ref, full_name, phone, email, county, town, specialties_json, application_json, status, created_at, updated_at, notification_status, notification_error, submission_key, email_normalized, id_type, id_hash, id_last4, id_country, identity_review_status, duplicate_of_application_ref)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING REVIEW', ?, ?, 'pending_configuration', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(applicationId, applicationRef, fullName, phone, email, county, town, JSON.stringify(specialties),
          JSON.stringify(safe), now, now,
          (!env.RESEND_API_KEY || !env.BUSINESS_NOTIFICATION_EMAIL || !env.RESEND_FROM_EMAIL) ? 'Email notification provider is not configured.' : null,
          submissionKey, emailNormalized, idType, identityHash, identityLast4, idCountry,
          duplicateIdentity ? 'DUPLICATE_PENDING_REVIEW' : 'NOT_REQUIRED', duplicateIdentity?.application_ref || null).run();
    } catch (insertError) {
      const racedSubmission = await env.DB.prepare(`SELECT application_ref, status, notification_status, business_email_status, customer_email_status
        FROM technician_applications WHERE submission_key = ?`).bind(submissionKey).first<any>();
      if (racedSubmission) {
        return json({
          success: true,
          applicationRef: racedSubmission.application_ref,
          status: racedSubmission.status,
          notificationStatus: racedSubmission.notification_status,
          businessEmailStatus: racedSubmission.business_email_status,
          customerEmailStatus: racedSubmission.customer_email_status,
          alreadySubmitted: true,
        }, 200);
      }
      throw insertError;
    }
    let notificationStatus = 'pending_configuration';
    let businessEmailStatus = 'pending_configuration';
    let customerEmailStatus = 'pending_configuration';
    let businessEmailError: string | null = null;
    let customerEmailError: string | null = null;
    if (env.RESEND_API_KEY && env.BUSINESS_NOTIFICATION_EMAIL && env.RESEND_FROM_EMAIL) {
      const skillsSummary = specialties.join(', ');
      const applicationSummary = [
        `Application reference: ${applicationRef}`,
        `Applicant: ${fullName}`,
        `Phone: ${phone}`,
        `Email: ${email}`,
        `Location: ${town}, ${county}`,
        `Skills / specialities: ${skillsSummary}`,
        `Application status: PENDING REVIEW`,
      ].join('\n');
      const sendApplicationEmail = async (recipient: string, subject: string, text: string, suffix: string) => {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `hynova-technician-application-${applicationRef}-${suffix}`,
          },
          body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [recipient], subject, text }),
        });
        if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}.`);
      };
      const [businessResult, customerResult] = await Promise.allSettled([
        sendApplicationEmail(
          env.BUSINESS_NOTIFICATION_EMAIL,
          `New HYNOVA Technician Application: ${applicationRef}`,
          `A new HYNOVA Technician Application has been submitted.\n\n${applicationSummary}\n\nPlease sign in to the HYNOVA Operations Portal to review the full application.`,
          'business',
        ),
        sendApplicationEmail(
          email,
          `HYNOVA Technician Application Received: ${applicationRef}`,
          `Hello ${fullName},\n\nThank you for applying to join the HYNOVA technician network. We have received your application successfully.\n\nYOUR APPLICATION SUMMARY\n${applicationSummary}\n\nOur operations team will review your information and contact you using the details provided. Submission does not mean approval or a confirmed engagement. Please keep your application reference for future communication.\n\nKind regards,\nHYNOVA Enterprises`,
          'applicant',
        ),
      ]);
      businessEmailStatus = businessResult.status === 'fulfilled' ? 'sent' : 'failed';
      customerEmailStatus = customerResult.status === 'fulfilled' ? 'sent' : 'failed';
      if (businessResult.status === 'rejected') businessEmailError = businessResult.reason instanceof Error ? businessResult.reason.message : 'Business notification request failed.';
      if (customerResult.status === 'rejected') customerEmailError = customerResult.reason instanceof Error ? customerResult.reason.message : 'Applicant confirmation request failed.';
      notificationStatus = businessEmailStatus === 'sent' && customerEmailStatus === 'sent' ? 'sent' : 'failed';
    } else {
      businessEmailError = 'Email notification provider is not configured.';
      customerEmailError = 'Email notification provider is not configured.';
    }
    const combinedError = [
      businessEmailError ? `Business email: ${businessEmailError}` : null,
      customerEmailError ? `Applicant email: ${customerEmailError}` : null,
    ].filter(Boolean).join(' ');
    await env.DB.prepare(`UPDATE technician_applications
      SET notification_status = ?, notification_error = ?, business_email_status = ?, business_email_error = ?,
          customer_email_status = ?, customer_email_error = ?, updated_at = ?
      WHERE application_ref = ?`)
      .bind(notificationStatus, combinedError || null, businessEmailStatus, businessEmailError,
        customerEmailStatus, customerEmailError, new Date().toISOString(), applicationRef).run();
    return json({ success: true, applicationRef, status: 'PENDING REVIEW', notificationStatus, businessEmailStatus, customerEmailStatus }, 201);
  }
  if (method === 'GET' && path === '/api/operations/technician-applications') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !allowedRoles.includes(auth.role || ''))) {
      return json({ success: false, error: 'Technician application access is restricted to authorized HYNOVA operations staff.' }, 403);
    }
    const result = await env.DB.prepare(`SELECT application_ref, full_name, phone, email, county, town, specialties_json, application_json, status, review_note, notification_status, notification_error, identity_review_status, duplicate_of_application_ref, id_type, id_country, id_last4, created_at, updated_at
      FROM technician_applications ORDER BY created_at DESC LIMIT 200`).all();
    return json({ success: true, applications: result.results.map((row: any) => ({...row, specialties: JSON.parse(row.specialties_json || '[]'), details: JSON.parse(row.application_json || '{}')})) });
  }
  const technicianReviewMatch = path.match(/^\/api\/operations\/technician-applications\/([^/]+)$/);
  if (method === 'PATCH' && technicianReviewMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !allowedRoles.includes(auth.role || ''))) {
      return json({ success: false, error: 'Technician application review is restricted to authorized HYNOVA operations staff.' }, 403);
    }
    const status = typeof body.status === 'string' ? body.status : '';
    const allowed = ['PENDING REVIEW', 'UNDER VERIFICATION', 'APPROVED', 'REJECTED', 'INACTIVE'];
    if (!allowed.includes(status)) return json({ success: false, error: 'Unsupported application status.' }, 400);
    const identityReviewStatus = typeof body.identityReviewStatus === 'string' ? body.identityReviewStatus : '';
    if (identityReviewStatus && !['DUPLICATE_PENDING_REVIEW', 'REVIEWED'].includes(identityReviewStatus)) return json({ success: false, error: 'Unsupported identity review status.' }, 400);
    const ref = decodeURIComponent(technicianReviewMatch[1]);
    const note = typeof body.reviewNote === 'string' ? body.reviewNote.trim().slice(0,1000) : '';
    const current = await env.DB.prepare('SELECT status, identity_review_status, review_note, full_name, email FROM technician_applications WHERE application_ref = ?')
      .bind(ref).first<{status:string;identity_review_status:string;review_note:string|null;full_name:string;email:string}>();
    if (!current) return json({ success: false, error: 'Application not found.' }, 404);
    const nextIdentityStatus = identityReviewStatus || current.identity_review_status;
    const statusChanged = current.status !== status;
    const identityChanged = current.identity_review_status !== nextIdentityStatus;
    const noteChanged = (current.review_note || '') !== note;
    const now = new Date().toISOString();
    const updated = await env.DB.prepare('UPDATE technician_applications SET status = ?, review_note = ?, reviewed_by = ?, identity_review_status = ?, updated_at = ? WHERE application_ref = ?')
      .bind(status, note || null, auth.user.user_id, nextIdentityStatus, now, ref).run();
    if (!updated.meta.changes) return json({ success: false, error: 'Application was not updated.' }, 409);
    if (statusChanged || identityChanged || noteChanged) {
      await env.DB.prepare('INSERT INTO technician_application_audit (audit_id, application_ref, actor_type, actor_ref, action, change_summary_json, created_at) VALUES (?, ?, \'ADMIN\', ?, ?, ?, ?)')
        .bind(`aud_${randomHex(12)}`, ref, auth.user.user_id, identityChanged ? 'APPLICATION_AND_IDENTITY_REVIEW' : 'APPLICATION_STATUS_REVIEW',
          JSON.stringify({ fromStatus: current.status, toStatus: status, fromIdentityReviewStatus: current.identity_review_status, toIdentityReviewStatus: nextIdentityStatus, reviewNoteChanged: noteChanged }), now).run();
    }
    let applicantNotification: 'not_required' | 'sent' | 'failed' | 'pending_configuration' = 'not_required';
    let applicantNotificationError: string | null = null;
    if (['UNDER VERIFICATION', 'APPROVED', 'REJECTED'].includes(status)) {
      const reservation = await env.DB.prepare(`
        INSERT INTO technician_application_status_notifications
          (notification_id, application_ref, status, delivery_status, attempts, created_at, updated_at)
        VALUES (?, ?, ?, 'pending', 1, ?, ?)
        ON CONFLICT(application_ref, status) DO UPDATE SET
          delivery_status = 'pending', attempts = technician_application_status_notifications.attempts + 1,
          last_error = NULL, updated_at = ?
        WHERE technician_application_status_notifications.delivery_status IN ('failed', 'pending_configuration')
      `).bind(`tsn_${randomHex(12)}`, ref, status, now, now, now).run();
      if (reservation.meta.changes) {
        const delivery = await sendTechnicianStatusEmail(env, { applicationRef: ref, fullName: current.full_name, email: current.email, status: status as TechnicianStatusEmail['status'] });
        applicantNotification = delivery.status;
        applicantNotificationError = delivery.error;
        await env.DB.prepare(`
          UPDATE technician_application_status_notifications
          SET delivery_status = ?, last_error = ?, updated_at = ?
          WHERE application_ref = ? AND status = ?
        `).bind(delivery.status, delivery.error, new Date().toISOString(), ref, status).run();
      } else {
        const existing = await env.DB.prepare('SELECT delivery_status, last_error FROM technician_application_status_notifications WHERE application_ref = ? AND status = ?')
          .bind(ref, status).first<{delivery_status:string;last_error:string|null}>();
        applicantNotification = existing?.delivery_status === 'sent' ? 'sent'
          : existing?.delivery_status === 'pending' || existing?.delivery_status === 'pending_configuration' ? 'pending_configuration' : 'failed';
        applicantNotificationError = existing?.last_error || null;
      }
    }
    return json({ success: true, applicationRef: ref, status, identityReviewStatus: nextIdentityStatus, applicantNotification, applicantNotificationError });
  }
  if (method === 'POST' && path === '/api/leads') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const service = typeof body.service === 'string' ? body.service : '';
    const details = typeof body.details === 'string' ? body.details.trim() : '';
    const county = typeof body.county === 'string' ? body.county.trim() : '';
    const town = typeof body.town === 'string' ? body.town.trim() : '';
    const consent = body.consent === true;
    const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
    const allowedServices = [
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
    ];
    if (honeypot) return json({ success: true, leadRef: 'received' });
    if (!name || name.length > 120 || !phone || phone.length > 24
      || !allowedServices.includes(service) || details.length < 8 || details.length > 1200
      || !county || county.length > 100 || !town || town.length > 120 || !consent
      || !email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ success: false, error: 'Please check your details and consent before submitting.' }, 400);
    }
    if (!/^((\+?254)|0)?[17]\d{8}$/.test(phone.replace(/[\s-]/g, ''))) {
      return json({ success: false, error: 'Enter a valid Kenyan mobile number.' }, 400);
    }
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown';
    const ipHash = await sha256(`hynova-public-lead:${ip}`);
    const windowStart = nowMs - 15 * 60 * 1000;
    await env.DB.prepare(`
      INSERT INTO public_lead_rate_limits (ip_hash, window_started_at, request_count)
      VALUES (?, ?, 1)
      ON CONFLICT(ip_hash) DO UPDATE SET
        request_count = CASE WHEN window_started_at <= ? THEN 1 ELSE request_count + 1 END,
        window_started_at = CASE WHEN window_started_at <= ? THEN ? ELSE window_started_at END
    `).bind(ipHash, nowMs, windowStart, windowStart, nowMs).run();
    const rate = await env.DB.prepare('SELECT request_count FROM public_lead_rate_limits WHERE ip_hash = ?')
      .bind(ipHash).first<{ request_count: number }>();
    if ((rate?.request_count || 0) > 5) {
      return json({ success: false, error: 'Too many requests. Please try again in 15 minutes.' }, 429);
    }
    const leadId = `lead_${randomHex(16)}`;
    const leadRef = `HYN-ENQ-${new Date().getUTCFullYear()}-${randomHex(4).toUpperCase()}`;
    const organizationId = env.PLATFORM_ORGANIZATION_ID || null;
    await env.DB.prepare(`
      INSERT INTO lead_enquiries (
        lead_id, lead_ref, organization_id, customer_name, customer_phone,
        customer_email, requested_service, customer_request, county, town,
        source, consent_to_contact, follow_up_status, email_notification_status,
        email_notification_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public-guided-discovery', 1, 'New',
        'pending_configuration', ?, ?, ?)
    `).bind(leadId, leadRef, organizationId, name, phone, email || null, service, details, county, town,
      (!env.RESEND_API_KEY || !env.BUSINESS_NOTIFICATION_EMAIL || !env.RESEND_FROM_EMAIL)
        ? 'Email notification provider is not configured.' : null,
      now, now).run();
    let emailNotification = 'pending_configuration';
    if (env.RESEND_API_KEY && env.BUSINESS_NOTIFICATION_EMAIL && env.RESEND_FROM_EMAIL) {
      const delivery = await sendLeadEmails(env, { lead_ref: leadRef, customer_name: name, customer_phone: phone, customer_email: email, requested_service: service, customer_request: details, county, town });
      emailNotification = delivery.status;
      await env.DB.prepare(`UPDATE lead_enquiries SET email_notification_status = ?, email_notification_error = ?, updated_at = ? WHERE lead_id = ?`)
        .bind(delivery.status, delivery.error, new Date().toISOString(), leadId).run();
    }
    return json({ success: true, leadRef, emailNotification }, 201);
  }
  const leadStatusMatch = path.match(/^\/api\/operations\/leads\/([^/]+)$/);
  if (method === 'PATCH' && leadStatusMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (
      !auth.tenantId || auth.tenantId !== env.PLATFORM_ORGANIZATION_ID ||
      !auth.role || !allowedRoles.includes(auth.role)
    )) {
      return json({ success: false, error: 'Operations lead access is restricted to authorized HYNOVA staff.' }, 403);
    }
    const requestedStatus = typeof body.followUpStatus === 'string' ? body.followUpStatus : '';
    if (!LEAD_FOLLOW_UP_STATUSES.includes(requestedStatus as LeadFollowUpStatus)) return json({ success: false, error: 'Unsupported follow-up status.' }, 400);
    const status = requestedStatus as LeadFollowUpStatus;
    const leadRef = decodeURIComponent(leadStatusMatch[1]);
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    if (idempotencyKey.length > 128) return json({ success: false, error: 'The update idempotency key is too long.' }, 400);
    const transition = await transitionLeadStatus(env, {
      leadRef, organizationId: env.PLATFORM_ORGANIZATION_ID || auth.tenantId || '',
      newStatus: status, actorUserId: auth.user.user_id, idempotencyKey: idempotencyKey || null
    });
    if (transition.outcome === 'not_found') return json({ success: false, error: 'Enquiry not found.' }, 404);
    if (transition.outcome === 'conflict') return json({ success: false, error: transition.error || 'The enquiry status could not be updated.' }, 409);
    return json({
      success: true, leadRef, followUpStatus: status,
      previousStatus: transition.previousStatus || null,
      statusChanged: transition.outcome === 'changed',
      duplicateRequest: transition.outcome === 'duplicate',
      notification: transition.notification ? {
        notificationId: transition.notification.notification_id,
        deliveryStatus: transition.notification.delivery_status,
        attempts: transition.notification.attempts,
        error: transition.notification.last_error
      } : null
    });
  }

  const leadStatusRetryMatch = path.match(/^\/api\/operations\/leads\/([^/]+)\/status-notifications\/([^/]+)\/retry$/);
  if (method === 'POST' && leadStatusRetryMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (!auth.tenantId || auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !allowedRoles.includes(auth.role || ''))) {
      return json({ success: false, error: 'Operations lead access is restricted to authorized HYNOVA staff.' }, 403);
    }
    const leadRef = decodeURIComponent(leadStatusRetryMatch[1]);
    const notificationId = decodeURIComponent(leadStatusRetryMatch[2]);
    const row = await env.DB.prepare(`SELECT n.notification_id, n.lead_ref, n.previous_status, n.new_status,
        n.idempotency_key, n.actor_user_id, n.recipient_email, n.subject, n.delivery_status, n.attempts, n.last_error,
        n.triggered_at, n.sent_at, n.updated_at, l.customer_name, l.customer_phone, l.customer_email,
        l.requested_service, l.customer_request, l.county, l.town, l.follow_up_status
      FROM website_enquiry_status_notifications n
      JOIN lead_enquiries l ON l.lead_ref = n.lead_ref
      WHERE n.notification_id = ? AND n.lead_ref = ? AND l.organization_id = ?`)
      .bind(notificationId, leadRef, env.PLATFORM_ORGANIZATION_ID || auth.tenantId || null)
      .first<LeadStatusNotificationRow & LeadStatusRow>();
    if (!row) return json({ success: false, error: 'Status notification not found.' }, 404);
    if (row.delivery_status === 'sent') return json({ success: true, status: 'sent', alreadySent: true });
    if (row.delivery_status === 'pending' && Date.now() - Date.parse(row.updated_at) < 10 * 60 * 1000) return json({ success: false, status: 'pending', error: 'This notification is still being processed. Try again after ten minutes if it remains pending.' }, 409);
    const claimed = await env.DB.prepare(`UPDATE website_enquiry_status_notifications
      SET delivery_status = 'pending', last_error = NULL, updated_at = ?
      WHERE notification_id = ? AND (delivery_status IN ('failed', 'pending_configuration') OR (delivery_status = 'pending' AND datetime(updated_at) < datetime('now', '-10 minutes')))`)
      .bind(new Date().toISOString(), notificationId).run();
    if (!claimed.meta.changes) return json({ success: false, error: 'Notification is not available for retry.' }, 409);
    const delivery = await sendLeadStatusEmail(env, row, {
      notification_id: row.notification_id, previous_status: row.previous_status,
      new_status: row.new_status, recipient_email: row.recipient_email,
      subject: row.subject, triggered_at: row.triggered_at
    });
    const sentAt = delivery.status === 'sent' ? new Date().toISOString() : null;
    await env.DB.prepare(`UPDATE website_enquiry_status_notifications
      SET delivery_status = ?, attempts = CASE WHEN ? = 'pending_configuration' THEN attempts ELSE attempts + 1 END,
          last_error = ?, sent_at = ?, updated_at = ?
      WHERE notification_id = ?`)
      .bind(delivery.status, delivery.status, delivery.error, sentAt, new Date().toISOString(), notificationId).run();
    return json({ success: delivery.status === 'sent', status: delivery.status, error: delivery.error });
  }

  const leadNotifyMatch = path.match(/^\/api\/operations\/leads\/([^/]+)\/notify$/);
  if (method === 'POST' && leadNotifyMatch) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (
      !auth.tenantId || auth.tenantId !== env.PLATFORM_ORGANIZATION_ID ||
      !auth.role || !allowedRoles.includes(auth.role)
    )) {
      return json({ success: false, error: 'Operations lead access is restricted to authorized HYNOVA staff.' }, 403);
    }
    const leadRef = decodeURIComponent(leadNotifyMatch[1]);
    const lead = await env.DB.prepare(`
      SELECT lead_ref, customer_name, customer_phone, customer_email,
        requested_service, customer_request, county, town, email_notification_status
      FROM lead_enquiries WHERE lead_ref = ? AND organization_id = ?
    `).bind(leadRef, env.PLATFORM_ORGANIZATION_ID || null).first<{
      lead_ref: string; customer_name: string; customer_phone: string; customer_email: string | null;
      requested_service: string; customer_request: string; county: string; town: string;
      email_notification_status: string;
    }>();
    if (!lead) return json({ success: false, error: 'Enquiry not found.' }, 404);
    if (lead.email_notification_status === 'sent') return json({ success: true, status: 'sent', alreadySent: true });
    if (!env.RESEND_API_KEY || !env.BUSINESS_NOTIFICATION_EMAIL || !env.RESEND_FROM_EMAIL) {
      return json({ success: false, error: 'Email notification provider is not configured.' }, 503);
    }
    const delivery = await sendLeadEmails(env, { lead_ref: lead.lead_ref, customer_name: lead.customer_name, customer_phone: lead.customer_phone, customer_email: lead.customer_email || '', requested_service: lead.requested_service, customer_request: lead.customer_request, county: lead.county, town: lead.town });
    await env.DB.prepare(`UPDATE lead_enquiries SET email_notification_status = ?, email_notification_error = ?, updated_at = ? WHERE lead_ref = ? AND organization_id = ?`)
      .bind(delivery.status, delivery.error, new Date().toISOString(), leadRef, env.PLATFORM_ORGANIZATION_ID || null).run();
    if (delivery.status !== 'sent') return json({ success: false, status: delivery.status, error: delivery.error || 'One or more email copies could not be delivered. The enquiry is still saved.' }, 502);
    return json({ success: true, status: 'sent' });
  }
  if (method === 'GET' && path === '/api/operations/leads') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (
      !auth.tenantId || auth.tenantId !== env.PLATFORM_ORGANIZATION_ID ||
      !auth.role || !allowedRoles.includes(auth.role)
    )) {
      return json({ success: false, error: 'Operations lead access is restricted to authorized HYNOVA staff.' }, 403);
    }
    const organizationId = env.PLATFORM_ORGANIZATION_ID || auth.tenantId || null;
    const result = await env.DB.prepare(`
      SELECT lead_ref, customer_name, customer_phone, customer_email,
        requested_service, customer_request, county, town, source,
        follow_up_status, email_notification_status, email_notification_error, created_at
      FROM lead_enquiries WHERE organization_id = ? ORDER BY created_at DESC LIMIT 100
    `).bind(organizationId).all();
    const notifications = await env.DB.prepare(`
      SELECT n.notification_id, n.lead_ref, n.previous_status, n.new_status, n.actor_user_id,
        COALESCE(u.display_name, u.email, n.actor_user_id) AS actor_label, n.recipient_email, n.subject, n.delivery_status, n.attempts, n.last_error, n.triggered_at, n.sent_at
      FROM website_enquiry_status_notifications n
      JOIN lead_enquiries l ON l.lead_ref = n.lead_ref
      LEFT JOIN users u ON u.user_id = n.actor_user_id
      WHERE l.organization_id = ? ORDER BY n.triggered_at DESC LIMIT 500
    `).bind(organizationId).all();
    const byLead = new Map<string, unknown[]>();
    for (const notification of (notifications.results || []) as Array<Record<string, unknown>>) {
      const list = byLead.get(String(notification.lead_ref)) || [];
      list.push(notification);
      byLead.set(String(notification.lead_ref), list);
    }
    return json({ success: true, leads: (result.results || []).map((lead: any) => ({
      ...lead, statusNotifications: byLead.get(String(lead.lead_ref)) || []
    })) });
  }
  if (method === 'POST' && path === '/api/recommend') {
    const requestedService = typeof body.requestedService === 'string'
      ? body.requestedService
      : Array.isArray(body.needs) && body.needs.length === 1 && typeof body.needs[0] === 'string'
        ? body.needs[0]
        : '';
    const customerRequest = typeof body.customerRequest === 'string'
      ? body.customerRequest
      : typeof body.goals === 'string' ? body.goals : '';
    const assessment = buildPreliminaryAssessment(requestedService, customerRequest);
    if (!assessment) {
      return json({
        success: false,
        error: 'Select exactly one requested service and describe what you need. We will not infer additional services.'
      }, 400);
    }
    return json({ success: true, data: assessment });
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
  if (method === 'GET' && path === '/api/sheets/worksheets') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !auth.role) return json({ success: false, error: 'An active tenant membership is required.' }, 403);
    const operationsRoles = ['OWNER', 'ADMIN', 'SALES', 'DISPATCH', 'OPERATIONS', 'FINANCE', 'EXECUTIVE'];
    const customer = auth.role === 'CUSTOMER';
    if (!customer && !operationsRoles.includes(auth.role)) {
      return json({ success: false, error: 'Your role cannot view organization-wide operational records.' }, 403);
    }
    const organizationId = customer ? null : auth.tenantId;
    const data: Record<string, unknown> = {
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
    return json({ success: true, data, isConnectedToGoogle: false });
  }
  if (method === 'POST' && path === '/api/sheets/customer/register') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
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
  if (method === 'POST' && path === '/api/sheets/quote/create') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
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
    if (!auth.tenantId || !['OWNER', 'ADMIN', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Organization administrator access is required to create technicians.' }, 403);
    }
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 160) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
    const baseCounty = typeof body.baseCounty === 'string' ? body.baseCounty.trim().slice(0, 120) : '';
    if (!fullName || !phone || !baseCounty) return json({ success: false, error: 'Name, phone number, and base county are required.' }, 400);
    const technician = {
      ...body,
      technicianId: createRecordId('HYN-TECH'),
      fullName, phone, baseCounty,
      // Manual creation is a pending directory record only. Active technician
      // status is granted exclusively by the approved-application onboarding route.
      status: 'Onboarding',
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
    if (!auth.tenantId || !['OWNER', 'ADMIN', 'FINANCE'].includes(auth.role || '')) {
      return json({ success: false, error: 'Finance or organization administrator access is required to issue invoices.' }, 403);
    }
    const quoteRef = typeof body.quoteRef === 'string' ? body.quoteRef.trim() : '';
    const depositAmountKes = Number(body.depositAmountKes);
    if (!quoteRef || !Number.isSafeInteger(depositAmountKes) || depositAmountKes <= 0) {
      return json({ success: false, error: 'An accepted quote and a positive whole-number KES deposit are required.' }, 400);
    }
    const quote = await env.DB.prepare(`SELECT quote_ref, tenant_id, organization_id, user_id, grand_total_kes, status
      FROM quotes WHERE quote_ref = ? AND (tenant_id = ? OR organization_id = ?)`)
      .bind(quoteRef, auth.tenantId, auth.tenantId)
      .first<{ quote_ref: string; tenant_id: string; organization_id: string | null; user_id: string; grand_total_kes: number; status: string }>();
    if (!quote) return json({ success: false, error: 'Quote not found in this organization.' }, 404);
    if (quote.status !== 'Accepted') return json({ success: false, error: 'Only accepted quotes can be invoiced.' }, 409);
    if (depositAmountKes > quote.grand_total_kes) return json({ success: false, error: 'Deposit cannot exceed the accepted quote total.' }, 400);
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
    return json({ success: true, invoice: { invoiceId, invoiceNumber, quoteRef, amountKes: quote.grand_total_kes, depositAmountKes, status: 'issued', createdAt } }, 201);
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
      const quotes = auth.role === 'CUSTOMER'
        ? await env.DB.prepare('SELECT * FROM quotes WHERE tenant_id = ? ORDER BY created_at DESC').bind(tenantId).all()
        : await env.DB.prepare('SELECT * FROM quotes WHERE tenant_id = ? OR organization_id = ? ORDER BY created_at DESC')
          .bind(tenantId, tenantId).all();
      return json({ success: true, tenantId, count: quotes.results.length, quotes: quotes.results });
    }
    const quoteMatch = path.match(/^\/api\/customer\/quotes\/([^/]+)$/);
    if (method === 'GET' && quoteMatch) {
      const quoteRef = decodeURIComponent(quoteMatch[1]);
      const quote = auth.role === 'CUSTOMER'
        ? await env.DB.prepare('SELECT * FROM quotes WHERE tenant_id = ? AND quote_ref = ?').bind(tenantId, quoteRef).first()
        : await env.DB.prepare('SELECT * FROM quotes WHERE (tenant_id = ? OR organization_id = ?) AND quote_ref = ?')
          .bind(tenantId, tenantId, quoteRef).first();
      return quote ? json({ success: true, quote }) : json({ success: false, error: 'Quote not found.' }, 404);
    }
    const quoteStatusMatch = path.match(/^\/api\/customer\/quotes\/([^/]+)\/status$/);
    if (method === 'PATCH' && quoteStatusMatch) {
      const quoteRef = decodeURIComponent(quoteStatusMatch[1]);
      const status = typeof body.status === 'string' ? body.status.trim() : '';
      const customerStatuses = ['Accepted', 'Declined'];
      const staffStatuses = ['Active Quote', 'Accepted', 'Declined', 'Expired', 'Converted to Order', 'In Progress', 'Completed'];
      if (auth.role === 'CUSTOMER' ? !customerStatuses.includes(status) : !staffStatuses.includes(status)) {
        return json({ success: false, error: auth.role === 'CUSTOMER'
          ? 'Customers may only accept or decline a quote.'
          : 'An allowed quote status is required.' }, 400);
      }
      if (auth.role !== 'CUSTOMER' && !['OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
        return json({ success: false, error: 'Your role cannot update quote status.' }, 403);
      }
      const result = auth.role === 'CUSTOMER'
        ? await env.DB.prepare("UPDATE quotes SET status = ? WHERE tenant_id = ? AND quote_ref = ? AND status = 'Active Quote'")
          .bind(status, tenantId, quoteRef).run()
        : await env.DB.prepare('UPDATE quotes SET status = ? WHERE (tenant_id = ? OR organization_id = ?) AND quote_ref = ?')
          .bind(status, tenantId, tenantId, quoteRef).run();
      return result.meta.changes ? json({ success: true, quoteRef, status }) : json({ success: false, error: 'Quote not found.' }, 404);
    }
    if (method === 'GET' && path === '/api/customer/orders') {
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