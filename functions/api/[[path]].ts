import { HynovaAdvisorEngine } from '../../src/services/advisorEngine';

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
  OTP_SECRET_SALT?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_VERIFY_SERVICE_SID?: string;
  TWILIO_PHONE_NUMBER?: string;
  AT_API_KEY?: string;
  AT_USERNAME?: string;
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
  if (!env.OTP_SECRET_SALT?.trim()) missing.push('OTP_SECRET_SALT');
  if (!env.PLATFORM_ORGANIZATION_ID?.trim()) missing.push('PLATFORM_ORGANIZATION_ID');

  const hasTwilioVerify = Boolean(
    env.TWILIO_ACCOUNT_SID?.trim()
    && env.TWILIO_AUTH_TOKEN?.trim()
    && env.TWILIO_VERIFY_SERVICE_SID?.trim()
  );
  const hasTwilioSms = Boolean(
    env.TWILIO_ACCOUNT_SID?.trim()
    && env.TWILIO_AUTH_TOKEN?.trim()
    && env.TWILIO_PHONE_NUMBER?.trim()
  );
  const hasAfricasTalking = Boolean(env.AT_API_KEY?.trim() && env.AT_USERNAME?.trim());
  if (!hasTwilioVerify && !hasTwilioSms && !hasAfricasTalking) {
    missing.push('SMS provider (Twilio Verify, Twilio SMS, or Africa\'s Talking)');
  }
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
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 3;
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
  const token = getBearerToken(request) || getCookieToken(request);
  if (!token || token.split('.').length === 3) return null;

  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(`
    SELECT u.user_id, u.firebase_uid, u.phone, u.email, u.display_name,
           s.tenant_id, tm.role, s.expires_at
    FROM sessions s
    JOIN users u ON u.user_id = s.user_id
    LEFT JOIN tenant_memberships tm
      ON tm.tenant_id = s.tenant_id AND tm.user_id = s.user_id AND tm.status = 'active'
    WHERE s.token_hash = ?
      AND (s.tenant_id IS NULL OR EXISTS (
        SELECT 1 FROM tenants t WHERE t.tenant_id = s.tenant_id AND t.status = 'active'
      ))
  `).bind(tokenHash).first<UserRow & { tenant_id: string | null; role: string | null; expires_at: number }>();
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }

  const platformAdmin = Boolean(row.firebase_uid && getPlatformAdminUids(env).has(row.firebase_uid));
  if (!platformAdmin && !row.role) return null;
  return {
    user: row,
    tenantId: row.tenant_id,
    role: row.role || (platformAdmin ? 'ADMIN' : null),
    platformAdmin
  };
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

const normalizePhone = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  let phone = raw.trim().replace(/[\s\-().]/g, '');
  if (/^0[17]\d{8}$/.test(phone)) phone = `+254${phone.slice(1)}`;
  else if (/^254\d{9}$/.test(phone)) phone = `+${phone}`;
  else if (!phone.startsWith('+')) phone = `+${phone}`;
  return /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null;
};

const otpHash = (phone: string, code: string, salt: string): Promise<string> =>
  sha256(`${code}:${phone}:${salt}`);

const sendSms = async (phone: string, code: string, env: Env): Promise<{ provider: string; requestId: string }> => {
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID) {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/Verifications`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ To: phone, Channel: 'sms' })
    });
    const data = await response.json() as { sid?: string; message?: string };
    if (!response.ok || !data.sid) throw new Error(data.message || `Twilio Verify returned HTTP ${response.status}`);
    return { provider: 'TWILIO_VERIFY', requestId: data.sid };
  }

  const message = `Your HYNOVA security verification code is: ${code}. Valid for 10 minutes.`;
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_PHONE_NUMBER) {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ From: env.TWILIO_PHONE_NUMBER, To: phone, Body: message })
    });
    const data = await response.json() as { sid?: string; message?: string };
    if (!response.ok || !data.sid) throw new Error(data.message || `Twilio SMS returned HTTP ${response.status}`);
    return { provider: 'TWILIO_SMS', requestId: data.sid };
  }

  if (env.AT_API_KEY && env.AT_USERNAME) {
    const response = await fetch('https://api.africastalking.com/version1/messaging', {
      method: 'POST',
      headers: { apiKey: env.AT_API_KEY, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ username: env.AT_USERNAME, to: phone, message })
    });
    const data = await response.json() as {
      SMSMessageData?: { Recipients?: Array<{ status?: string; messageId?: string }> };
    };
    const recipient = data.SMSMessageData?.Recipients?.[0];
    if (!response.ok || recipient?.status !== 'Success') throw new Error(recipient?.status || `Africa's Talking returned HTTP ${response.status}`);
    return { provider: 'AFRICAS_TALKING', requestId: recipient.messageId || `req_${randomHex(8)}` };
  }

  throw new Error('No live SMS provider is configured');
};

const createCustomerSession = async (env: Env, phone: string, name?: string, email?: string) => {
  const existingUser = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone).first<UserRow>();
  const userId = existingUser?.user_id || `usr_${randomHex(16)}`;
  const user = existingUser || {
    user_id: userId,
    firebase_uid: null,
    phone,
    email: email || null,
    display_name: name || null
  };

  if (!existingUser) {
    await env.DB.prepare(`
      INSERT INTO users (user_id, phone, email, display_name, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(phone) DO NOTHING
    `).bind(userId, phone, email || null, name || null, new Date().toISOString()).run();
  } else if (name || email) {
    await env.DB.prepare(`
      UPDATE users SET display_name = COALESCE(?, display_name), email = COALESCE(?, email)
      WHERE user_id = ?
    `).bind(name || null, email || null, userId).run();
  }

  const persistedUser = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone).first<UserRow>();
  if (!persistedUser) throw new Error('Could not create or load customer identity');

  let membership = await env.DB.prepare(`
    SELECT tm.tenant_id FROM tenant_memberships tm
    JOIN tenants t ON t.tenant_id = tm.tenant_id
    WHERE tm.user_id = ? AND tm.role = 'CUSTOMER' AND tm.status = 'active'
      AND t.tenant_type = 'customer' AND t.status = 'active'
  `).bind(persistedUser.user_id).first<{ tenant_id: string }>();

  if (!membership) {
    const tenantId = `ten_c_${persistedUser.user_id}`;
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(`
        INSERT OR IGNORE INTO tenants (tenant_id, tenant_type, name, created_at)
        VALUES (?, 'customer', ?, ?)
      `).bind(tenantId, persistedUser.display_name || phone, now),
      env.DB.prepare(`
        INSERT OR IGNORE INTO tenant_memberships (tenant_id, user_id, role, created_at)
        VALUES (?, ?, 'CUSTOMER', ?)
      `).bind(tenantId, persistedUser.user_id, now)
    ]);
    membership = { tenant_id: tenantId };
  }

  const session = await createSession(env, persistedUser.user_id, membership.tenant_id);
  return { user: persistedUser, tenantId: membership.tenant_id, ...session };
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
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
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
  const body = method === 'POST' || method === 'PATCH' ? await parseBody(request) : {};

  if (method === 'GET' && path === '/api/health') {
    return json({ success: true, service: 'HYNOVA Cloudflare API', timestamp: new Date().toISOString() });
  }

  if (method === 'POST' && path === '/api/auth/phone/send-otp') {
    const phone = normalizePhone(body.phone);
    if (!phone) return json({ success: false, status: 'INVALID_PHONE', message: 'Enter a valid phone number.' }, 400);
    if (!env.OTP_SECRET_SALT) return json({ success: false, error: 'OTP_SECRET_SALT is not configured.' }, 503);

    const now = Date.now();
    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
    const hourWindow = Math.floor(now / (60 * 60 * 1000));
    const dayWindow = Math.floor(now / (24 * 60 * 60 * 1000));
    const ipBucket = await sha256(`${env.OTP_SECRET_SALT}:ip:${clientIp}:${hourWindow}`);
    const phoneBucket = await sha256(`${env.OTP_SECRET_SALT}:phone:${phone}:${dayWindow}`);
    await env.DB.batch([
      env.DB.prepare(`
        INSERT INTO otp_rate_limits (bucket_key, request_count, window_start)
        VALUES (?, 1, ?)
        ON CONFLICT(bucket_key) DO UPDATE SET request_count = request_count + 1
      `).bind(ipBucket, now),
      env.DB.prepare(`
        INSERT INTO otp_rate_limits (bucket_key, request_count, window_start)
        VALUES (?, 1, ?)
        ON CONFLICT(bucket_key) DO UPDATE SET request_count = request_count + 1
      `).bind(phoneBucket, now),
      env.DB.prepare('DELETE FROM otp_rate_limits WHERE window_start < ?').bind(now - 48 * 60 * 60 * 1000)
    ]);
    const [ipLimit, phoneLimit] = await Promise.all([
      env.DB.prepare('SELECT request_count FROM otp_rate_limits WHERE bucket_key = ?').bind(ipBucket).first<{ request_count: number }>(),
      env.DB.prepare('SELECT request_count FROM otp_rate_limits WHERE bucket_key = ?').bind(phoneBucket).first<{ request_count: number }>()
    ]);
    if ((ipLimit?.request_count || 0) > 10 || (phoneLimit?.request_count || 0) > 5) {
      return json({ success: false, status: 'RATE_LIMITED', message: 'Too many verification requests. Please try again later.' }, 429);
    }

    const prior = await env.DB.prepare(`
      SELECT provider, resend_available_at FROM otp_verifications
      WHERE phone = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1
    `).bind(phone).first<{ provider: string; resend_available_at: number }>();
    if (prior && prior.resend_available_at > now) {
      const cooldownSeconds = Math.ceil((prior.resend_available_at - now) / 1000);
      return json({ success: false, status: 'COOLDOWN', provider: prior.provider, cooldownSeconds, message: `Please wait ${cooldownSeconds} seconds before requesting another code.` }, 429);
    }

    const isVerify = Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID);
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
    try {
      const provider = await sendSms(phone, code, env);
      const id = `otp_${randomHex(16)}`;
      await env.DB.prepare(`
        INSERT INTO otp_verifications
          (id, phone, code_hash, provider, provider_request_id, expires_at, resend_available_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        id,
        phone,
        isVerify ? '' : await otpHash(phone, code, env.OTP_SECRET_SALT),
        provider.provider,
        provider.requestId,
        now + OTP_TTL_MS,
        now + OTP_RESEND_MS,
        new Date(now).toISOString()
      ).run();
      return json({ success: true, status: 'ACCEPTED', provider: provider.provider, message: `Verification code sent to ${phone}.` });
    } catch (error) {
      console.error('OTP delivery failed:', error);
      return json({ success: false, status: 'BLOCKED', provider: 'NONE', message: error instanceof Error ? error.message : 'SMS delivery failed.' }, 503);
    }
  }

  if (method === 'POST' && path === '/api/auth/phone/verify-otp') {
    const phone = normalizePhone(body.phone);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!phone || !/^\d{4,8}$/.test(code)) return json({ success: false, status: 'INVALID_CODE', message: 'Enter a valid phone number and verification code.' }, 400);
    if (!env.OTP_SECRET_SALT) return json({ success: false, error: 'OTP_SECRET_SALT is not configured.' }, 503);

    const otp = await env.DB.prepare(`
      SELECT * FROM otp_verifications
      WHERE phone = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1
    `).bind(phone).first<{
      id: string; code_hash: string; provider: string; provider_request_id: string;
      attempts: number; expires_at: number;
    }>();
    if (!otp) return json({ success: false, status: 'NO_ACTIVE_OTP', message: 'Request a new verification code.' }, 400);
    if (otp.expires_at <= Date.now()) {
      await env.DB.prepare("UPDATE otp_verifications SET status = 'expired' WHERE id = ?").bind(otp.id).run();
      return json({ success: false, status: 'EXPIRED', message: 'This verification code has expired.' }, 410);
    }
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      await env.DB.prepare("UPDATE otp_verifications SET status = 'exhausted' WHERE id = ?").bind(otp.id).run();
      return json({ success: false, status: 'EXHAUSTED', message: 'Maximum verification attempts exceeded.' }, 410);
    }

    let verified = false;
    if (otp.provider === 'TWILIO_VERIFY' && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID) {
      const response = await fetch(`https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/VerificationCheck`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({ To: phone, Code: code })
      });
      const data = await response.json() as { status?: string; message?: string };
      if (!response.ok) return json({ success: false, status: 'INVALID_CODE', message: data.message || 'Code verification failed.' }, 400);
      verified = data.status === 'approved';
    } else {
      const submittedHash = await otpHash(phone, code, env.OTP_SECRET_SALT);
      verified = timingSafeEqual(submittedHash, otp.code_hash);
      if (!verified) {
        const attempts = otp.attempts + 1;
        await env.DB.prepare(`
          UPDATE otp_verifications SET attempts = ?, status = ?
          WHERE id = ?
        `).bind(attempts, attempts >= OTP_MAX_ATTEMPTS ? 'exhausted' : 'pending', otp.id).run();
        return json({
          success: false,
          status: attempts >= OTP_MAX_ATTEMPTS ? 'EXHAUSTED' : 'INVALID_CODE',
          attemptsRemaining: Math.max(0, OTP_MAX_ATTEMPTS - attempts),
          message: attempts >= OTP_MAX_ATTEMPTS ? 'Maximum verification attempts exceeded.' : 'Incorrect verification code.'
        }, attempts >= OTP_MAX_ATTEMPTS ? 410 : 400);
      }
    }
    if (!verified) return json({ success: false, status: 'INVALID_CODE', message: 'Incorrect verification code.' }, 400);

    await env.DB.prepare("UPDATE otp_verifications SET status = 'verified' WHERE id = ?").bind(otp.id).run();
    const session = await createCustomerSession(
      env,
      phone,
      typeof body.name === 'string' ? body.name.trim() : undefined,
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined
    );
    return json({
      success: true,
      status: 'VERIFIED',
      message: 'Phone verified successfully.',
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt,
      tenantId: session.tenantId,
      userId: session.user.user_id,
      role: 'CUSTOMER'
    }, 200, {
      'Set-Cookie': `hynova_session=${encodeURIComponent(session.sessionToken)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`
    });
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
    const previousToken = getBearerToken(request) || getCookieToken(request);
    if (previousToken) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(previousToken)).run();
    const session = await createSession(env, auth.user.user_id, tenantId);
    return json({ success: true, sessionToken: session.sessionToken, expiresAt: session.expiresAt, tenantId, role: membership.role });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    const tokens = new Set<string>();
    for (const token of [getBearerToken(request), getCookieToken(request)]) {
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

  const customerAuth = path.startsWith('/api/customer/');
  if (customerAuth) {
    const auth = await requireAuth(request, env);
    if (isResponse(auth)) return auth;
    if (!auth.tenantId || !['CUSTOMER', 'OWNER', 'ADMIN', 'SALES', 'OPERATIONS', 'EXECUTIVE'].includes(auth.role || '')) {
      return json({ success: false, error: 'An active customer or organization membership is required.' }, 403);
    }
    const tenantId = auth.tenantId;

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
