import { buildPreliminaryAssessment } from '../shared/recommendation-policy';
import { calculateTechnicianProjectPricing } from '../shared/hynova-technician-pricing';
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
    const ipHash = await sha256(`hynova-technician-application:${ip}`);
    const nowMs = Date.now(), windowStart = nowMs - 60 * 60 * 1000;
    await env.DB.prepare(`INSERT INTO public_lead_rate_limits (ip_hash, window_started_at, request_count)
      VALUES (?, ?, 1) ON CONFLICT(ip_hash) DO UPDATE SET
      request_count = CASE WHEN window_started_at <= ? THEN 1 ELSE request_count + 1 END,
      window_started_at = CASE WHEN window_started_at <= ? THEN ? ELSE window_started_at END`)
      .bind(ipHash, nowMs, windowStart, windowStart, nowMs).run();
    const rate = await env.DB.prepare('SELECT request_count FROM public_lead_rate_limits WHERE ip_hash = ?')
      .bind(ipHash).first<{request_count:number}>();
    if ((rate?.request_count || 0) > 3) return json({ success: false, error: 'Application limit reached. Please try again later.' }, 429);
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
    await env.DB.prepare(`INSERT INTO technician_applications
      (application_id, application_ref, full_name, phone, email, county, town, specialties_json, application_json, status, created_at, updated_at, notification_status, notification_error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING REVIEW', ?, ?, 'pending_configuration', ?)`)
      .bind(applicationId, applicationRef, fullName, phone, email, county, town, JSON.stringify(specialties),
        JSON.stringify(safe), now, now,
        (!env.RESEND_API_KEY || !env.BUSINESS_NOTIFICATION_EMAIL || !env.RESEND_FROM_EMAIL) ? 'Email notification provider is not configured.' : null).run();
    let notificationStatus = 'pending_configuration';
    if (env.RESEND_API_KEY && env.BUSINESS_NOTIFICATION_EMAIL && env.RESEND_FROM_EMAIL) {
      try {
        const mail = await fetch('https://api.resend.com/emails', {method:'POST',
          headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`hynova-technician-application-${applicationRef}`},
          body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:[env.BUSINESS_NOTIFICATION_EMAIL],subject:`New HYNOVA Technician Application: ${applicationRef}`,
            text:`A new HYNOVA Technician Application has been submitted.\\nReference: ${applicationRef}\\nApplicant: ${fullName}\\nEmail: ${email}\\nCounty: ${county}\\nTown: ${town}\\nStatus: PENDING REVIEW. Sign in to the HYNOVA Operations Portal to review the application.`})});
        notificationStatus = mail.ok ? 'sent' : 'failed';
        await env.DB.prepare('UPDATE technician_applications SET notification_status = ?, notification_error = ?, updated_at = ? WHERE application_ref = ?')
          .bind(notificationStatus, mail.ok ? null : `Email provider returned HTTP ${mail.status}.`, new Date().toISOString(), applicationRef).run();
      } catch {
        notificationStatus = 'failed';
        await env.DB.prepare('UPDATE technician_applications SET notification_status = ?, notification_error = ?, updated_at = ? WHERE application_ref = ?')
          .bind(notificationStatus, 'Email notification request failed.', new Date().toISOString(), applicationRef).run();
      }
    }
    return json({ success: true, applicationRef, status: 'PENDING REVIEW', notificationStatus }, 201);
  }

  if (method === 'GET' && path === '/api/operations/technician-applications') {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    const allowedRoles = ['OWNER', 'ADMIN', 'OPERATIONS', 'EXECUTIVE'];
    if (!auth.platformAdmin && (auth.tenantId !== env.PLATFORM_ORGANIZATION_ID || !allowedRoles.includes(auth.role || ''))) {
      return json({ success: false, error: 'Technician application access is restricted to authorized HYNOVA operations staff.' }, 403);
    }
    const result = await env.DB.prepare(`SELECT application_ref, full_name, phone, email, county, town, specialties_json, application_json, status, review_note, notification_status, notification_error, created_at, updated_at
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
    const ref = decodeURIComponent(technicianReviewMatch[1]);
    const note = typeof body.reviewNote === 'string' ? body.reviewNote.trim().slice(0,1000) : '';
    const updated = await env.DB.prepare('UPDATE technician_applications SET status = ?, review_note = ?, reviewed_by = ?, updated_at = ? WHERE application_ref = ?')
      .bind(status, note || null, auth.user.user_id, new Date().toISOString(), ref).run();
    return updated.meta.changes ? json({ success: true, applicationRef: ref, status }) : json({ success: false, error: 'Application not found.' }, 404);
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
    const status = typeof body.followUpStatus === 'string' ? body.followUpStatus : '';
    const allowedStatuses = ['New', 'Contacted', 'Survey Requested', 'Survey Booked', 'Survey Completed', 'Quote Prepared', 'Converted', 'Closed'];
    if (!allowedStatuses.includes(status)) return json({ success: false, error: 'Unsupported follow-up status.' }, 400);
    const leadRef = decodeURIComponent(leadStatusMatch[1]);
    const updated = await env.DB.prepare(`
      UPDATE lead_enquiries SET follow_up_status = ?, updated_at = ?
      WHERE lead_ref = ? AND organization_id = ?
    `).bind(status, new Date().toISOString(), leadRef, env.PLATFORM_ORGANIZATION_ID || null).run();
    if (!updated.meta.changes) return json({ success: false, error: 'Enquiry not found.' }, 404);
    return json({ success: true, leadRef, followUpStatus: status });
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
    const result = await env.DB.prepare(`
      SELECT lead_ref, customer_name, customer_phone, customer_email,
        requested_service, customer_request, county, town, source,
        follow_up_status, email_notification_status, email_notification_error, created_at
      FROM lead_enquiries
      WHERE organization_id = ?
      ORDER BY created_at DESC
      LIMIT 100
    `).bind(env.PLATFORM_ORGANIZATION_ID || null).all();
    return json({ success: true, leads: result.results || [] });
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
    const staffRoles = ['OWNER', 'ADMIN', 'SALES', 'TECHNICIAN', 'SUPPLIER', 'PARTNER', 'DISPATCH', 'OPERATIONS', 'FINANCE', 'EXECUTIVE'];
    const customer = auth.role === 'CUSTOMER';
    if (!customer && !staffRoles.includes(auth.role)) return json({ success: false, error: 'Your role cannot view operational records.' }, 403);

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
