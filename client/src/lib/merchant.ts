import { randomId } from './crypto';
import * as db from './db';
import { api } from './net';
import type { MerchantRequestQR, PaymentQR, Receipt, Session } from './types';
import { verifyPaymentOffline } from './verify';

/** Provision trusted issuer key while online so verification works offline later. */
export async function provisionIssuerKey() {
  const k = await api('/api/issuer/public-key');
  if (k.serverTime) await db.setClockOffset(new Date(k.serverTime).getTime() - Date.now());
  await db.setIssuerKeyCache({ ...k, fetchedAt: new Date().toISOString() });
  return k;
}

export function makeRequest(s: Session, amountPaisa?: number): MerchantRequestQR {
  return {
    t: 'OPR',
    v: 1,
    merchantId: s.profile.id,
    merchantName: s.profile.name,
    requestId: randomId('rq_').slice(0, 20),
    currency: 'PKR',
    ...(amountPaisa ? { amountPaisa } : {}),
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  };
}

/** Permanent store QR: merchant identity only, safe to print. Payments still expire individually (15 min). */
export function storeQR(s: Session): MerchantRequestQR {
  return { t: 'OPR', v: 1, merchantId: s.profile.id, merchantName: s.profile.name, currency: 'PKR', static: true };
}

export async function verifyAndStore(s: Session, p: PaymentQR) {
  const issuer = await db.getIssuerKeyCache();
  if (!issuer) throw new Error('Issuer key not provisioned. Go online once to download it.');
  const receipts = await db.listReceipts();
  const result = await verifyPaymentOffline(p, {
    merchantId: s.profile.id,
    issuerJwk: issuer.jwk,
    issuerKid: issuer.kid,
    now: Date.now() + (await db.getClockOffset()),
    isDuplicate: async (id) => !!(await db.getReceipt(id)),
    spentOnAllowance: async (alId) =>
      receipts.filter((r) => r.tx.allowanceId === alId && r.status !== 'REJECTED').reduce((sum, r) => sum + r.tx.amountPaisa, 0),
  });
  let receipt: Receipt | undefined;
  if (result.ok) {
    receipt = {
      txId: p.tx.txId, tx: p.tx, sig: p.sig, al: p.al, alSig: p.alSig,
      status: 'OFFLINE_VERIFIED', settlement: 'PENDING', checks: result.checks, verifiedAt: new Date(Date.now() + (await db.getClockOffset())).toISOString(),
    };
    await db.putReceipt(receipt);
  }
  return { ...result, receipt };
}

let syncMerchantInFlight: Promise<{ synced: number; results: any[] }> | null = null;
/** Concurrent callers share one upload (avoids duplicate uploads; the server is idempotent anyway). */
export function syncMerchant(s: Session) {
  if (!syncMerchantInFlight) syncMerchantInFlight = syncMerchantOnce(s).finally(() => { syncMerchantInFlight = null; });
  return syncMerchantInFlight;
}

async function syncMerchantOnce(s: Session) {
  const pending = (await db.listReceipts()).filter((r) => !r.syncedAt);
  if (!pending.length) return { synced: 0, results: [] as any[] };
  const { results } = await api('/api/sync/receipts', {
    token: s.token,
    body: { items: pending.map((r) => ({ tx: r.tx, sig: r.sig, allowance: r.al, allowanceSig: r.alSig })) },
  });
  for (const r of results) {
    const rec = pending.find((p) => p.txId === r.txId);
    if (rec) await db.putReceipt({ ...rec, status: r.status, settlement: r.settlement, reason: r.reason, syncedAt: new Date().toISOString() });
  }
  return { synced: results.length, results };
}
