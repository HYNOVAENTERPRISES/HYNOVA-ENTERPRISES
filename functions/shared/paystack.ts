export const KES_SUBUNITS_PER_SHILLING = 100;

export const toPaystackSubunits = (amountKes: number): number => {
  if (!Number.isSafeInteger(amountKes) || amountKes <= 0) throw new Error('Payment amount must be a positive whole number of KES.');
  const subunits = amountKes * KES_SUBUNITS_PER_SHILLING;
  if (!Number.isSafeInteger(subunits)) throw new Error('Payment amount exceeds the supported range.');
  return subunits;
};

export interface PaystackTransaction {
  status?: unknown;
  reference?: unknown;
  currency?: unknown;
  amount?: unknown;
  id?: unknown;
}

export const isMatchingPaystackTransaction = (
  transaction: PaystackTransaction,
  expected: { reference: string; amountKes: number }
): boolean =>
  transaction.reference === expected.reference
  && transaction.currency === 'KES'
  && transaction.amount === toPaystackSubunits(expected.amountKes);

export const isSuccessfulPaystackTransaction = (
  transaction: PaystackTransaction,
  expected: { reference: string; amountKes: number }
): boolean => transaction.status === 'success' && isMatchingPaystackTransaction(transaction, expected);

export const isTerminalUnpaidPaystackTransaction = (transaction: PaystackTransaction): boolean =>
  transaction.status === 'failed' || transaction.status === 'abandoned';

const constantTimeEqual = (left: string, right: string): boolean => {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
};

const hmacSha512Hex = async (secret: string, message: Uint8Array): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const stableMessage = new Uint8Array(message.byteLength);
  stableMessage.set(message);
  const signature = await crypto.subtle.sign('HMAC', key, stableMessage.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

export const verifyPaystackLegacyWebhookSignature = async (
  rawBody: ArrayBuffer | Uint8Array,
  header: string | null,
  secretKey: string
): Promise<boolean> => {
  if (!header || !secretKey.startsWith('sk_test_')) return false;
  const signature = header.trim();
  if (!/^[a-f0-9]{128}$/i.test(signature)) return false;
  const bodyBytes = rawBody instanceof ArrayBuffer ? new Uint8Array(rawBody) : rawBody;
  const expected = await hmacSha512Hex(secretKey, bodyBytes);
  return constantTimeEqual(signature.toLowerCase(), expected);
};

export const verifyPaystackWebhookSignature = async (
  rawBody: ArrayBuffer | Uint8Array,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<boolean> => {
  if (!header || !secret.startsWith('whsec_')) return false;
  let timestamp: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [rawKey, ...rest] = part.split('=');
    const key = rawKey?.trim();
    const value = rest.join('=').trim();
    if (key === 't') {
      if (timestamp !== null || !/^\d+$/.test(value)) return false;
      timestamp = value;
    } else if (key === 'v1') {
      const separator = value.indexOf(':');
      if (separator >= 0) signatures.push(value.slice(separator + 1));
    }
  }
  if (timestamp === null || !signatures.length || Math.abs(nowSeconds - Number(timestamp)) > 300) return false;
  const bodyBytes = rawBody instanceof ArrayBuffer ? new Uint8Array(rawBody) : rawBody;
  const prefix = new TextEncoder().encode(`${timestamp}.`);
  const signedMessage = new Uint8Array(prefix.length + bodyBytes.length);
  signedMessage.set(prefix);
  signedMessage.set(bodyBytes, prefix.length);
  const expected = await hmacSha512Hex(secret, signedMessage);
  return signatures.some((signature) => /^[a-f0-9]{128}$/.test(signature) && constantTimeEqual(signature, expected));
};
