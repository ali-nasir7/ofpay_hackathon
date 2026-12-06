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
  if (o?.t !== 'OPR' || !o.merchantId || !o.merchantName || !o.requestId) throw new Error('Not an OfflinePay merchant request QR');
  if (new Date(o.expiresAt).getTime() < Date.now()) throw new Error('This merchant request has expired — ask for a new QR');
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
    requestId: req.requestId,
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

let syncCustomerInFlight: Promise<{ synced: number; results: any[] }> | null = null;
/** Concurrent callers share one upload (avoids duplicate uploads; the server is idempotent anyway). */
export function syncCustomer(s: Session) {
  if (!syncCustomerInFlight) syncCustomerInFlight = syncCustomerOnce(s).finally(() => { syncCustomerInFlight = null; });
  return syncCustomerInFlight;
}

async function syncCustomerOnce(s: Session) {
  const pending = (await db.listTxs()).filter((t) => !t.syncedAt);
  if (!pending.length) return { synced: 0, results: [] as any[] };
  const { results } = await api('/api/sync/transactions', { token: s.token, body: { items: pending.map((t) => ({ tx: t.tx, sig: t.sig })) } });
  for (const r of results) {
    const t = pending.find((p) => p.txId === r.txId);
    if (t) await db.putTx({ ...t, status: r.status, settlement: r.settlement, reason: r.reason, syncedAt: new Date().toISOString() });
  }
  return { synced: results.length, results };
}
