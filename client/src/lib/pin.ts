/**
 * Device payment PIN. Protects offline signing on THIS device (someone holding an unlocked phone cannot pay).
 * Stored only as a salted PBKDF2-SHA256 hash in IndexedDB; never sent to the server. Resets on a fresh password login.
 */
import * as db from './db';

interface PinRecord { salt: string; hash: string; failures: number; lockedUntil?: number }
const KEY = 'paymentPin';
const ITERATIONS = 150_000;
export const PIN_LENGTH = 4;
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITERATIONS }, key, 256));
}

export const hasPin = async () => !!(await db.kvGet<PinRecord>(KEY));
export const clearPin = () => db.kvDel(KEY);

export async function setPin(pin: string) {
  if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) throw new Error(`PIN must be ${PIN_LENGTH} digits`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await db.kvSet(KEY, { salt: b64(salt), hash: await derive(pin, salt), failures: 0 } satisfies PinRecord);
}

/** Returns ok, or the remaining lockout in ms after too many wrong attempts. */
export async function verifyPin(pin: string): Promise<{ ok: boolean; lockedForMs?: number; attemptsLeft?: number }> {
  const rec = await db.kvGet<PinRecord>(KEY);
  if (!rec) return { ok: false };
  const now = Date.now();
  if (rec.lockedUntil && rec.lockedUntil > now) return { ok: false, lockedForMs: rec.lockedUntil - now };
  const ok = (await derive(pin, unb64(rec.salt))) === rec.hash;
  if (ok) {
    await db.kvSet(KEY, { ...rec, failures: 0, lockedUntil: undefined });
    return { ok: true };
  }
  const failures = rec.failures + 1;
  const locked = failures >= MAX_FAILURES;
  await db.kvSet(KEY, { ...rec, failures: locked ? 0 : failures, lockedUntil: locked ? now + LOCK_MS : undefined });
  return locked ? { ok: false, lockedForMs: LOCK_MS } : { ok: false, attemptsLeft: MAX_FAILURES - failures };
}
