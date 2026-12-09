import { exportPublicJwk, generateDeviceKey, randomId, randomNonce, signCanonical } from './crypto';
import * as db from './db';
import { api } from './net';
import type { LocalAllowance, LocalTx, MerchantRequestQR, PaymentQR, Session, TxPayload } from './types';

export async function ensureDeviceKey(): Promise<CryptoKeyPair> {
  let k = await db.getDeviceKey();
  if (!k) {
    k = await generateDeviceKey();
    await db.setDeviceKey(k);
  }
  return k;
}

export async function registerDeviceKey(s: Session) {
  const k = await ensureDeviceKey();
  await api('/api/customer/public-key', { token: s.token, body: { jwk: await exportPublicJwk(k.publicKey) } });
}

export interface WalletInfo {
  balancePaisa: number;
  reservedPaisa: number;
  allowances: { id: string; amountPaisa: number; spentPaisa: number; issuedAt: string; expiresAt: string; status: string }[];
  fetchedAt: string;
}

export async function fetchWallet(s: Session): Promise<WalletInfo> {
  const w = await api('/api/customer/wallet', { token: s.token });
  const info = { ...w, fetchedAt: new Date().toISOString() };
  await db.kvSet('wallet', info);
  return info;
}
export const cachedWallet = () => db.kvGet<WalletInfo>('wallet');

export async function reserveAllowance(s: Session, amountPaisa: number) {
  await registerDeviceKey(s);
  const r = await api('/api/allowances', { token: s.token, body: { amountPaisa } });
  await db.setClockOffset(new Date(r.allowance.issuedAt).getTime() - Date.now());
  const list = await db.getAllowances();
  list.push({ allowance: r.allowance, issuerSig: r.issuerSig, spentPaisa: 0 });
  await db.setAllowances(list);
  return r;
}

export const remaining = (a: LocalAllowance) => a.allowance.amountPaisa - a.spentPaisa;
export const isActive = (a: LocalAllowance) => new Date(a.allowance.expiresAt).getTime() > Date.now();

export async function offlineSummary() {
  const list = (await db.getAllowances()).filter(isActive);
  return {
    allowances: list,
    totalPaisa: list.reduce((s, a) => s + a.allowance.amountPaisa, 0),
    remainingPaisa: list.reduce((s, a) => s + remaining(a), 0),
  };
}

export function parseMerchantQR(text: string): MerchantRequestQR {
  let o: any;
  try {
    o = JSON.parse(text.trim());
  } catch {
    throw new Error('Not a valid OfflinePay merchant code');
  }
  if (o?.t !== 'OPR' || !o.merchantId || !o.merchantName || (!o.requestId && !o.static)) throw new Error('Not an OfflinePay merchant QR');
  if (o.expiresAt && new Date(o.expiresAt).getTime() < Date.now()) throw new Error('This merchant request has expired — ask for a new QR');
  return o;
}

/** Sign a payment offline and deduct from the local allowance. Private key never leaves the device. */
export async function createPayment(req: MerchantRequestQR, amountPaisa: number, customerId: string): Promise<PaymentQR> {
  if (!Number.isInteger(amountPaisa) || amountPaisa <= 0) throw new Error('Enter a valid amount');
  const list = await db.getAllowances();
  const al = list.find((a) => isActive(a) && remaining(a) >= amountPaisa);
  if (!al) throw new Error('Insufficient offline allowance');
  const keys = await ensureDeviceKey();
  const now = new Date(Date.now() + (await db.getClockOffset()));
  const tx: TxPayload = {
    v: 1,
    txId: randomId('tx_'),
    allowanceId: al.allowance.allowanceId,
    customerId,
    merchantId: req.merchantId,
    ...(req.requestId ? { requestId: req.requestId } : {}),
    amountPaisa,
    currency: 'PKR',
    nonce: randomNonce(),
    timestamp: now.toISOString(),
    expiry: new Date(now.getTime() + 15 * 60_000).toISOString(),
  };
  const sig = await signCanonical(keys.privateKey, tx);
  al.spentPaisa += amountPaisa;
  await db.setAllowances(list);
  const local: LocalTx = {
    txId: tx.txId, tx, sig, merchantName: req.merchantName, status: 'CREATED', settlement: 'PENDING', createdAt: now.toISOString(),
  };
  const qr: PaymentQR = { t: 'OPP', v: 1, tx, sig, al: al.allowance, alSig: al.issuerSig };
  local.qr = JSON.stringify(qr);
  await db.putTx(local);
  return qr;
}

/** Status to display for a customer transaction (a synced SYNC_PENDING record is a hold awaiting the merchant receipt). */
export const displayStatus = (t: LocalTx) => (!t.syncedAt ? 'SYNC_PENDING' : t.status === 'SYNC_PENDING' ? 'AWAITING_MERCHANT' : t.status);

/** Mirrors server RELEASE_GRACE_MS: a hold can be released 2 minutes after the payment QR expired. */
export const RELEASE_GRACE_MS = 2 * 60_000;
export const releasableAt = (t: LocalTx) => new Date(new Date(t.tx.expiry).getTime() + RELEASE_GRACE_MS);
/** Payments that may still be holding allowance and were never claimed by a merchant. */
export const canRelease = (t: LocalTx) => !t.releasedAt && (t.status === 'CREATED' || t.status === 'SYNC_PENDING' || t.status === 'REJECTED');

async function adjustSpent(allowanceId: string, delta: number) {
  const list = await db.getAllowances();
  const al = list.find((a) => a.allowance.allowanceId === allowanceId);
  if (!al) return;
  al.spentPaisa = Math.min(al.allowance.amountPaisa, Math.max(0, al.spentPaisa + delta));
  await db.setAllowances(list);
}

/**
 * Release the hold of a payment no merchant claimed. Requires the network: the backend confirms no merchant
 * receipt exists and records the release, so the amount can safely be reused. Only after the QR expired (+ grace).
 */
export async function releaseHold(s: Session, txId: string): Promise<LocalTx> {
  const t = (await db.listTxs()).find((x) => x.txId === txId);
  if (!t) throw new Error('Transaction not found');
  if (!canRelease(t)) throw new Error('This payment has no releasable hold');
  const now = new Date();
  try {
    const r = await api('/api/transactions/release', { token: s.token, body: { tx: t.tx, sig: t.sig } });
    await adjustSpent(t.tx.allowanceId, -t.tx.amountPaisa);
    const next: LocalTx = { ...t, status: r.status, settlement: r.settlement, reason: r.reason ?? undefined, syncedAt: t.syncedAt ?? now.toISOString(), releasedAt: now.toISOString() };
    await db.putTx(next);
    return next;
  } catch (e: any) {
    // The merchant already claimed it (or it's under review): record the authoritative status and keep the amount spent.
    if (e?.status === 409 && e.data?.status) {
      await db.putTx({ ...t, status: e.data.status, settlement: e.data.settlement ?? t.settlement, reason: e.data.reason ?? t.reason, syncedAt: t.syncedAt ?? now.toISOString() });
    }
    throw e;
  }
}

let syncCustomerInFlight: Promise<{ synced: number; results: any[] }> | null = null;
/** Concurrent callers share one upload (avoids duplicate uploads; the server is idempotent anyway). */
export function syncCustomer(s: Session) {
  if (!syncCustomerInFlight) syncCustomerInFlight = syncCustomerOnce(s).finally(() => { syncCustomerInFlight = null; });
  return syncCustomerInFlight;
}

async function syncCustomerOnce(s: Session) {
  const pending = (await db.listTxs()).filter((t) => !t.syncedAt);
  let results: any[] = [];
  if (pending.length) {
    ({ results } = await api('/api/sync/transactions', { token: s.token, body: { items: pending.map((t) => ({ tx: t.tx, sig: t.sig })) } }));
    for (const r of results) {
      const t = pending.find((p) => p.txId === r.txId);
      if (t) await db.putTx({ ...t, status: r.status, settlement: r.settlement, reason: r.reason, syncedAt: new Date().toISOString() });
    }
  }
  await refreshStatuses(s);
  return { synced: results.length, results };
}

/**
 * Pull the authoritative status of synced records (e.g. a hold settled by the merchant's receipt).
 * If a released payment was later settled by a late merchant receipt, the amount is counted as spent again.
 */
async function refreshStatuses(s: Session) {
  const local = (await db.listTxs()).filter((t) => t.syncedAt && t.status !== 'RECONCILED');
  if (!local.length) return;
  const server = await api<{ id: string; status: LocalTx['status']; settlement: string; reason?: string | null }[]>('/api/transactions', { token: s.token });
  for (const t of local) {
    const r = server.find((x) => x.id === t.txId);
    if (!r || (r.status === t.status && r.settlement === t.settlement)) continue;
    let releasedAt = t.releasedAt;
    if (releasedAt && r.status === 'RECONCILED') {
      await adjustSpent(t.tx.allowanceId, t.tx.amountPaisa);
      releasedAt = undefined;
    }
    await db.putTx({ ...t, status: r.status, settlement: r.settlement, reason: r.reason ?? undefined, releasedAt });
  }
}
