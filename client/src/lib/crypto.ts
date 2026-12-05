/** Deterministic JSON — must match server/src/crypto.ts canonicalize(). */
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

export interface EcPublicJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIG = { name: 'ECDSA', hash: 'SHA-256' } as const;

export function b64url(buf: ArrayBuffer): string {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

/** Private key is generated NON-extractable and stays inside IndexedDB as a CryptoKey. */
export async function generateDeviceKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ALG, false, ['sign', 'verify']);
}

export async function exportPublicJwk(key: CryptoKey): Promise<EcPublicJwk> {
  const j = await crypto.subtle.exportKey('jwk', key);
  return { kty: 'EC', crv: 'P-256', x: j.x!, y: j.y! };
}

export async function signCanonical(privateKey: CryptoKey, payload: unknown): Promise<string> {
  const sig = await crypto.subtle.sign(SIG, privateKey, new TextEncoder().encode(canonicalize(payload)));
  return b64url(sig);
}

export async function verifyCanonical(jwk: EcPublicJwk, payload: unknown, sig: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, ALG, false, ['verify']);
    return await crypto.subtle.verify(SIG, key, fromB64url(sig) as BufferSource, new TextEncoder().encode(canonicalize(payload)));
  } catch {
    return false;
  }
}

export function randomId(prefix = ''): string {
  return prefix + crypto.randomUUID();
}

export function randomNonce(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return b64url(b.buffer);
}
