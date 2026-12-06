import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Deterministic JSON: object keys sorted recursively. Identical implementation on the client. */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return (
    '{' +
    Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k]))
      .join(',') +
    '}'
  );
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export interface EcPublicJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

export function pickPublicJwk(j: any): EcPublicJwk {
  return { kty: 'EC', crv: 'P-256', x: j.x, y: j.y };
}

const KEY_DIR = path.resolve(process.cwd(), 'keys');
const KEY_FILE = path.join(KEY_DIR, 'issuer.json');

interface IssuerKey {
  kid: string;
  privateKey: crypto.KeyObject;
  publicJwk: EcPublicJwk;
}

let issuer: IssuerKey | null = null;

/** Issuer key lives only on the backend (env ISSUER_PRIVATE_JWK or generated file in ./keys, git-ignored). */
export function getIssuerKey(): IssuerKey {
  if (issuer) return issuer;
  let privJwk: any;
  if (process.env.ISSUER_PRIVATE_JWK) {
    privJwk = JSON.parse(process.env.ISSUER_PRIVATE_JWK);
  } else if (process.env.VERCEL) {
    throw new Error("ISSUER_PRIVATE_JWK env var is required on Vercel (read-only filesystem)");
  } else if (fs.existsSync(KEY_FILE)) {
    privJwk = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
  } else {
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    privJwk = privateKey.export({ format: 'jwk' });
    fs.mkdirSync(KEY_DIR, { recursive: true });
    fs.writeFileSync(KEY_FILE, JSON.stringify(privJwk));
  }
  const privateKey = crypto.createPrivateKey({ key: privJwk, format: 'jwk' });
  const publicJwk = pickPublicJwk(privJwk);
  const kid = 'issuer-' + sha256(publicJwk.x + publicJwk.y).slice(0, 12);
  issuer = { kid, privateKey, publicJwk };
  return issuer;
}

/** ECDSA P-256 / SHA-256, signature as raw r||s (IEEE P1363) base64url — matches WebCrypto output. */
export function signIssuer(data: string): string {
  return crypto
    .sign('sha256', Buffer.from(data, 'utf8'), { key: getIssuerKey().privateKey, dsaEncoding: 'ieee-p1363' })
    .toString('base64url');
}

export function verifyEcdsa(jwk: EcPublicJwk, data: string, sigB64url: string): boolean {
  try {
    const key = crypto.createPublicKey({ key: pickPublicJwk(jwk) as any, format: 'jwk' });
    return crypto.verify(
      'sha256',
      Buffer.from(data, 'utf8'),
      { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sigB64url, 'base64url'),
    );
  } catch {
    return false;
  }
}

export const hashPassword = (pw: string) => sha256('offlinepay-demo-salt:' + pw);

const SECRET = () => process.env.SESSION_SECRET || 'dev-secret';

export function makeToken(payload: object): string {
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET()).update(body).digest('base64url');
  return body + '.' + mac;
}

export function readToken(token: string): any | null {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', SECRET()).update(body).digest('base64url');
  if (expected.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(mac))) return null;
  let payload: any;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  } catch {
    return null;
  }
  // Tokens without `exp` (customer/merchant sessions) keep working exactly as before.
  if (typeof payload?.exp === 'number' && Date.now() > payload.exp) return null;
  return payload;
}

/**
 * Back-office password. Must be configured via ADMIN_PASSWORD in production (Vercel).
 * Local development falls back to a documented dev-only value so tests can run without extra setup.
 */
export function adminPassword(): string | null {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return null;
  return 'admin-dev-only';
}

/** Short fingerprint of the admin password embedded in admin tokens: rotating the password revokes old tokens. */
export const adminPasswordTag = (pw: string) => sha256('offlinepay-admin:' + pw).slice(0, 16);

export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}
