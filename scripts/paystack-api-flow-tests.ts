import { onRequest } from '../functions/api/[[path]]';

type User = { uid: string; userId: string; tenantId: string; email: string };
type Invoice = {
  invoice_id: string; invoice_number: string; tenant_id: string; organization_id: string;
  user_id: string; amount_kes: number; deposit_amount_kes: number; status: string; created_at: string;
};
type Attempt = {
  payment_id: string; invoice_id: string; tenant_id: string; user_id: string; reference: string;
  amount_kes: number; payment_type: string; status: string; checkout_url: string | null;
  provider_transaction_id: string | null; created_at: string; updated_at: string;
};

class MemoryD1Statement {
  private values: unknown[] = [];
  constructor(private db: MemoryD1, private sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }
  async first<T = Record<string, unknown>>(): Promise<T | null> {
    return this.db.first(this.sql, this.values) as T | null;
  }
  async all<T = Record<string, unknown>>() {
    return { results: this.db.all(this.sql, this.values) as T[], success: true, meta: { changes: 0 } };
  }
  async run() {
    const changes = this.db.run(this.sql, this.values);
    return { results: [], success: true, meta: { changes } };
  }
}

class MemoryD1 {
  readonly invoices = new Map<string, Invoice>();
  readonly attempts = new Map<string, Attempt>();
  batchCalls = 0;
  successTransitions = 0;

  constructor(readonly users: User[]) {}

  prepare(sql: string) { return new MemoryD1Statement(this, sql); }

  async batch(statements: MemoryD1Statement[]) {
    this.batchCalls += 1;
    const results = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }

  first(sql: string, values: unknown[]): unknown {
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (normalized.includes('from sessions s')) {
      const uid = String(values[1]);
      const user = this.users.find((item) => item.uid === uid);
      if (!user) return null;
      return {
        user_id: user.userId, firebase_uid: user.uid, phone: null, email: user.email,
        display_name: 'Readiness Customer', tenant_id: user.tenantId, role: 'CUSTOMER',
        expires_at: Date.now() + 60_000
      };
    }
    if (normalized.includes('from invoices where invoice_id = ?')) {
      const invoice = this.invoices.get(String(values[0]));
      if (!invoice || invoice.tenant_id !== values[1] || invoice.user_id !== values[2]) return null;
      return invoice;
    }
    if (normalized.includes('select reference, amount_kes, checkout_url from payment_attempts')) {
      const invoiceId = String(values[0]);
      return Array.from(this.attempts.values()).find((row) => row.invoice_id === invoiceId && row.status === 'pending') || null;
    }
    if (normalized.includes('select coalesce(sum(amount_kes), 0) as paid_kes')) {
      const invoiceId = String(values[0]);
      return { paid_kes: Array.from(this.attempts.values())
        .filter((row) => row.invoice_id === invoiceId && row.status === 'success')
        .reduce((sum, row) => sum + row.amount_kes, 0) };
    }
    if (normalized.includes('from payment_attempts p where p.reference = ?')) {
      const row = this.attempts.get(String(values[0]));
      if (!row || row.tenant_id !== values[1] || row.user_id !== values[2]) return null;
      return { reference: row.reference, amount_kes: row.amount_kes, status: row.status, invoice_id: row.invoice_id };
    }
    if (normalized.includes("from payment_attempts where reference = ? and status = 'pending'")) {
      const row = this.attempts.get(String(values[0]));
      return row?.status === 'pending' ? { reference: row.reference, amount_kes: row.amount_kes } : null;
    }
    if (normalized.includes('select invoice_id from payment_attempts where reference = ?')) {
      const row = this.attempts.get(String(values[0]));
      return row ? { invoice_id: row.invoice_id } : null;
    }
    if (normalized.includes('select status, amount_kes from invoices where invoice_id = ?')) {
      const row = this.invoices.get(String(values[0]));
      if (!row || row.tenant_id !== values[1] || row.user_id !== values[2]) return null;
      return { status: row.status, amount_kes: row.amount_kes };
    }
    return null;
  }

  all(sql: string, values: unknown[]): unknown[] {
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (normalized.includes('from invoices i where i.tenant_id = ? and i.user_id = ?')) {
      return Array.from(this.invoices.values()).filter((row) => row.tenant_id === values[0] && row.user_id === values[1])
        .map((row) => this.invoiceWithTotals(row));
    }
    return [];
  }

  private invoiceWithTotals(invoice: Invoice) {
    const rows = Array.from(this.attempts.values()).filter((row) => row.invoice_id === invoice.invoice_id);
    return {
      ...invoice,
      paid_kes: rows.filter((row) => row.status === 'success').reduce((sum, row) => sum + row.amount_kes, 0),
      pending_kes: rows.filter((row) => row.status === 'pending').reduce((sum, row) => sum + row.amount_kes, 0),
      pending_checkout_url: rows.find((row) => row.status === 'pending')?.checkout_url || null
    };
  }

  run(sql: string, values: unknown[]): number {
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (normalized.startsWith('insert into payment_attempts')) {
      const row: Attempt = {
        payment_id: String(values[0]), invoice_id: String(values[1]), tenant_id: String(values[2]),
        user_id: String(values[3]), reference: String(values[4]), amount_kes: Number(values[5]),
        payment_type: String(values[6]), status: 'pending', checkout_url: null,
        provider_transaction_id: null, created_at: String(values[7]), updated_at: String(values[8])
      };
      if (Array.from(this.attempts.values()).some((attempt) => attempt.invoice_id === row.invoice_id && attempt.status === 'pending')) {
        throw new Error('UNIQUE constraint failed: idx_payment_attempts_one_pending_per_invoice');
      }
      this.attempts.set(row.reference, row);
      return 1;
    }
    if (normalized.startsWith("update payment_attempts set checkout_url = ?")) {
      const row = this.attempts.get(String(values[2]));
      if (!row || row.status !== 'pending') return 0;
      row.checkout_url = String(values[0]); row.updated_at = String(values[1]); return 1;
    }
    if (normalized.startsWith("update payment_attempts set status = 'failed'")) {
      const row = this.attempts.get(String(values[1]));
      if (!row || row.status !== 'pending') return 0;
      row.status = 'failed'; row.updated_at = String(values[0]); return 1;
    }
    if (normalized.startsWith("update payment_attempts set status = 'success'")) {
      const row = this.attempts.get(String(values[2]));
      if (!row || row.status !== 'pending') return 0;
      row.status = 'success'; row.provider_transaction_id = values[0] == null ? null : String(values[0]);
      row.updated_at = String(values[1]); this.successTransitions += 1; return 1;
    }
    if (normalized.startsWith("update invoices set status = 'paid'")) {
      const invoice = this.invoices.get(String(values[0]));
      if (!invoice) return 0;
      const paid = Array.from(this.attempts.values())
        .filter((attempt) => attempt.invoice_id === invoice.invoice_id && attempt.status === 'success')
        .reduce((sum, attempt) => sum + attempt.amount_kes, 0);
      if (paid >= invoice.amount_kes) { invoice.status = 'paid'; return 1; }
      return 0;
    }
    return 0;
  }
}

const encodeBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

export async function runPaystackApiFlowTests(
  assert: (condition: boolean, testName: string, details?: string) => void
): Promise<void> {
  const projectId = 'paystack-readiness-project';
  const webhookSecret = 'whsec_paystack_api_test_only';
  const keyPair = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey) as JsonWebKey & { kid?: string };
  publicJwk.kid = 'paystack-readiness-key';
  const users: User[] = [
    { uid: 'readiness-customer-a', userId: 'usr_readiness_a', tenantId: 'tenant_readiness_a', email: 'a@example.invalid' },
    { uid: 'readiness-customer-b', userId: 'usr_readiness_b', tenantId: 'tenant_readiness_b', email: 'b@example.invalid' }
  ];
  const db = new MemoryD1(users);
  const invoice = (id: string, user: User, amount: number, deposit: number): Invoice => ({
    invoice_id: id, invoice_number: 'HYN-TEST-' + id, tenant_id: user.tenantId, organization_id: 'hynova-platform',
    user_id: user.userId, amount_kes: amount, deposit_amount_kes: deposit, status: 'issued',
    created_at: new Date().toISOString()
  });
  db.invoices.set('invoice-main', invoice('invoice-main', users[0], 1000, 400));
  db.invoices.set('invoice-owner-b', invoice('invoice-owner-b', users[1], 800, 300));
  db.invoices.set('invoice-abandoned', invoice('invoice-abandoned', users[0], 600, 200));
  const providerStatuses = new Map<string, string>();
  const initializeRequests: Array<{ reference: string; amount: number }> = [];
  const tokens = new Map<string, string>();
  const getToken = async (user: User) => {
    const cached = tokens.get(user.uid);
    if (cached) return cached;
    const now = Math.floor(Date.now() / 1000);
    const head = encodeBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', kid: 'paystack-readiness-key' })));
    const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify({
      sub: user.uid, aud: projectId, iss: 'https://securetoken.google.com/' + projectId,
      exp: now + 3600, iat: now, auth_time: now, email: user.email, email_verified: true
    })));
    const unsigned = head + '.' + payload;
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, new TextEncoder().encode(unsigned));
    const token = unsigned + '.' + encodeBase64Url(new Uint8Array(signature));
    tokens.set(user.uid, token);
    return token;
  };
  const env = {
    DB: db,
    FIREBASE_PROJECT_ID: projectId,
    PLATFORM_ADMIN_UIDS: 'readiness-admin-only',
    PLATFORM_ORGANIZATION_ID: 'hynova-platform',
    PAYSTACK_SECRET_KEY: 'sk_test_readiness_only',
    PAYSTACK_WEBHOOK_SECRET: webhookSecret
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    if (url.includes('service_accounts/v1/jwk/securetoken')) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200, headers: { 'Cache-Control': 'public, max-age=3600' } });
    }
    if (url === 'https://api.paystack.co/transaction/initialize') {
      const request = JSON.parse(String(init?.body || '{}')) as { reference: string; amount: number };
      initializeRequests.push(request);
      return new Response(JSON.stringify({
        status: true, data: { reference: request.reference, authorization_url: 'https://checkout.paystack.com/' + request.reference }
      }), { status: 200 });
    }
    if (url.startsWith('https://api.paystack.co/transaction/verify/')) {
      const reference = decodeURIComponent(url.split('/').pop() || '');
      const attempt = db.attempts.get(reference);
      if (!attempt) return new Response(JSON.stringify({ status: false }), { status: 404 });
      return new Response(JSON.stringify({
        status: true,
        data: {
          id: 900001, reference, status: providerStatuses.get(reference) || 'pending',
          currency: 'KES', amount: attempt.amount_kes * 100
        }
      }), { status: 200 });
    }
    throw new Error('Unexpected fetch in Paystack API flow tests: ' + url);
  };

  const request = async (user: User, path: string, method = 'GET', body?: unknown): Promise<Response> => {
    const headers = new Headers({
      Authorization: 'Bearer ' + await getToken(user),
      'X-Session-Token': 'session-' + user.uid
    });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    return onRequest({
      request: new Request('https://example.invalid' + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body)
      }),
      env: env as never
    });
  };
  const webhook = async (reference: string) => {
    const rawBody = JSON.stringify({ event: 'charge.success', data: { reference } });
    const timestamp = Math.floor(Date.now() / 1000);
    const signingKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(webhookSecret), {
      name: 'HMAC', hash: 'SHA-512'
    }, false, ['sign']);
    const signature = await crypto.subtle.sign(
      'HMAC', signingKey, new TextEncoder().encode(timestamp + '.' + rawBody)
    );
    const hex = Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return onRequest({
      request: new Request('https://example.invalid/api/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Paystack-Signature': 't=' + timestamp + ',v1=whk_readiness:' + hex },
        body: rawBody
      }),
      env: env as never
    });
  };

  const legacyWebhook = async (reference: string, valid = true) => {
    const rawBody = JSON.stringify({ event: 'charge.success', data: { reference } });
    const signingKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.PAYSTACK_SECRET_KEY), {
      name: 'HMAC', hash: 'SHA-512'
    }, false, ['sign']);
    const signature = await crypto.subtle.sign('HMAC', signingKey, new TextEncoder().encode(rawBody));
    const hex = valid
      ? Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
      : '0'.repeat(128);
    return onRequest({
      request: new Request('https://example.invalid/api/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Paystack-Signature': hex },
        body: rawBody
      }),
      env: env as never
    });
  };

  try {
    const ownershipResponse = await request(users[0], '/api/customer/invoices/invoice-owner-b/payments', 'POST', { type: 'deposit' });
    assert(ownershipResponse.status === 404 && db.attempts.size === 0,
      'Invoice payment API denies a customer access to another tenant’s invoice');

    const concurrent = await Promise.all([
      request(users[0], '/api/customer/invoices/invoice-main/payments', 'POST', { type: 'deposit' }),
      request(users[0], '/api/customer/invoices/invoice-main/payments', 'POST', { type: 'deposit' })
    ]);
    const concurrentBodies = await Promise.all(concurrent.map((response) => response.json() as Promise<Record<string, unknown>>));
    const mainAttempts = Array.from(db.attempts.values()).filter((attempt) => attempt.invoice_id === 'invoice-main');
    assert(concurrent.some((response) => response.status === 200) && mainAttempts.length === 1 && mainAttempts[0].status === 'pending',
      'Concurrent checkout requests reserve only one pending payment attempt');

    const reference = mainAttempts[0].reference;
    const returnResponse = await request(users[0], '/api/customer/payments/verify', 'POST', { reference });
    const returnBody = await returnResponse.json() as { success?: boolean; status?: string };
    assert(returnResponse.status === 200 && returnBody.status === 'pending' && mainAttempts[0].status === 'pending',
      'Checkout return with a delayed Paystack result does not mark payment paid or release the reservation');

    providerStatuses.set(reference, 'success');
    const beforeWebhookSuccesses = db.successTransitions;
    const firstWebhook = await webhook(reference);
    const successCountAfterFirst = db.successTransitions;
    const duplicateWebhook = await webhook(reference);
    assert(firstWebhook.status === 200 && duplicateWebhook.status === 200
      && successCountAfterFirst === beforeWebhookSuccesses + 1
      && db.successTransitions === successCountAfterFirst,
      'Delayed webhook confirms payment once; duplicate delivery is idempotent');

    const balanceResponse = await request(users[0], '/api/customer/invoices/invoice-main/payments', 'POST', { type: 'balance' });
    const balanceBody = await balanceResponse.json() as { success?: boolean; reference?: string; amountKes?: number };
    assert(balanceResponse.status === 200 && balanceBody.amountKes === 600 && !!balanceBody.reference,
      'Balance checkout charges only the remaining invoice amount after the deposit');
    providerStatuses.set(balanceBody.reference || '', 'success');
    const balanceVerify = await request(users[0], '/api/customer/payments/verify', 'POST', { reference: balanceBody.reference });
    assert(balanceVerify.status === 200 && db.invoices.get('invoice-main')?.status === 'paid',
      'Verified deposit plus balance marks invoice paid at the exact total');
    const attemptCountBeforeOverpay = db.attempts.size;
    const overpay = await request(users[0], '/api/customer/invoices/invoice-main/payments', 'POST', { type: 'balance' });
    assert(overpay.status === 409 && db.attempts.size === attemptCountBeforeOverpay,
      'Paid invoice rejects additional payment attempts and prevents overpayment');

    const abandoned = db.invoices.get('invoice-abandoned')!;
    const oldAttempt: Attempt = {
      payment_id: 'pay_old', invoice_id: abandoned.invoice_id, tenant_id: abandoned.tenant_id,
      user_id: abandoned.user_id, reference: 'HYNABANDONED123', amount_kes: abandoned.deposit_amount_kes,
      payment_type: 'deposit', status: 'pending', checkout_url: 'https://checkout.paystack.com/HYNABANDONED123',
      provider_transaction_id: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    };
    db.attempts.set(oldAttempt.reference, oldAttempt);
    providerStatuses.set(oldAttempt.reference, 'abandoned');
    const recovery = await request(users[0], '/api/customer/invoices/invoice-abandoned/payments', 'POST', { type: 'deposit' });
    const recoveryBody = await recovery.json() as { success?: boolean; retryAllowed?: boolean; reference?: string };
    assert(recovery.status === 200 && recoveryBody.retryAllowed === true && oldAttempt.status === 'failed',
      'Only a Paystack-verified abandoned attempt is released for retry');

    env.PAYSTACK_WEBHOOK_SECRET = '';
    const retry = await request(users[0], '/api/customer/invoices/invoice-abandoned/payments', 'POST', { type: 'deposit' });
    const retryBody = await retry.json() as { success?: boolean; reference?: string; amountKes?: number };
    const newAttempt = retryBody.reference ? db.attempts.get(retryBody.reference) : null;
    assert(retry.status === 200 && !!newAttempt && newAttempt.status === 'pending'
      && newAttempt.reference !== oldAttempt.reference && newAttempt.amount_kes === 200,
      'Customer can retry a verified abandoned checkout without staff editing D1');

    const legacyReference = retryBody.reference || '';
    providerStatuses.set(legacyReference, 'success');
    const transitionsBeforeLegacy = db.successTransitions;
    const invalidLegacyWebhook = await legacyWebhook(legacyReference, false);
    const validLegacyWebhook = await legacyWebhook(legacyReference);
    assert(invalidLegacyWebhook.status === 401 && validLegacyWebhook.status === 200
      && newAttempt?.status === 'success' && db.successTransitions === transitionsBeforeLegacy + 1,
      'Test-mode legacy webhook verifies raw-body X-Paystack-Signature without whsec and rejects invalid signatures');

    assert(initializeRequests.map((entry) => entry.amount).includes(40000)
      && initializeRequests.map((entry) => entry.amount).includes(60000)
      && initializeRequests.map((entry) => entry.amount).includes(20000),
      'API sends exact deposit, remaining-balance, and retry amounts to Paystack in cents');
  } finally {
    globalThis.fetch = originalFetch;
  }
}
