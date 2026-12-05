/**
 * End-to-end test against a running server (default http://localhost:4000).
 * Uses the CLIENT's real crypto + offline verification modules (Node 22 WebCrypto).
 *   npm run test:e2e
 */
import { exportPublicJwk, generateDeviceKey, randomId, randomNonce, signCanonical } from '../../client/src/lib/crypto.ts';
import { verifyPaymentOffline } from '../../client/src/lib/verify.ts';

const BASE = process.env.API ?? 'http://localhost:4000';
let failures = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra !== undefined && !cond ? '  ' + JSON.stringify(extra) : ''}`);
  if (!cond) failures++;
};

async function call(path: string, body?: unknown, token?: string) {
  const r = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`${path}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

async function main() {
  await call('/api/demo/reset', {});
  const cust = await call('/api/auth/login', { username: 'ali', password: 'demo123', role: 'customer' });
  const mer = await call('/api/auth/login', { username: 'restaurant', password: 'demo123', role: 'merchant' });
  check('logins', !!cust.token && !!mer.token);

  const keys = await generateDeviceKey();
  await call('/api/customer/public-key', { jwk: await exportPublicJwk(keys.publicKey) }, cust.token);

  let w = await call('/api/customer/wallet', undefined, cust.token);
  check('initial balance PKR 10,000', w.balancePaisa === 1_000_000, w);

  const res = await call('/api/allowances', { amountPaisa: 200_000 }, cust.token);
  w = await call('/api/customer/wallet', undefined, cust.token);
  check('reserve PKR 2,000 -> balance 8,000 / reserved 2,000', w.balancePaisa === 800_000 && w.reservedPaisa === 200_000, w);

  // Merchant provisions issuer key while online
  const issuer = await call('/api/issuer/public-key');

  // ---- OFFLINE from here: customer signs, merchant verifies locally ----
  const mkTx = async (amountPaisa: number) => {
    const now = new Date();
    const tx = {
      v: 1 as const, txId: randomId('tx_'), allowanceId: res.allowance.allowanceId, customerId: cust.profile.id,
      merchantId: mer.profile.id, requestId: 'rq_test', amountPaisa, currency: 'PKR' as const, nonce: randomNonce(),
      timestamp: now.toISOString(), expiry: new Date(now.getTime() + 15 * 60_000).toISOString(),
    };
    return { t: 'OPP' as const, v: 1 as const, tx, sig: await signCanonical(keys.privateKey, tx), al: res.allowance, alSig: res.issuerSig };
  };
  const accepted = new Map<string, number>();
  const ctx = {
    merchantId: mer.profile.id, issuerJwk: issuer.jwk, issuerKid: issuer.kid,
    isDuplicate: async (id: string) => accepted.has(id),
    spentOnAllowance: async () => [...accepted.values()].reduce((a, b) => a + b, 0),
  };

  const p1 = await mkTx(100_000);
  const v1 = await verifyPaymentOffline(p1, ctx);
  check('offline verification of PKR 1,000 payment', v1.ok, v1.checks.filter((c) => !c.ok));
  accepted.set(p1.tx.txId, p1.tx.amountPaisa);

  const vdup = await verifyPaymentOffline(p1, ctx);
  check('local duplicate rejected', !vdup.ok && vdup.checks.some((c) => c.label.startsWith('Not a duplicate') && !c.ok));

  const tampered = { ...p1, tx: { ...p1.tx, txId: randomId('tx_'), amountPaisa: 150_000 } };
  check('tampered amount rejected (bad signature)', !(await verifyPaymentOffline(tampered, ctx)).ok);

  const wrongMerchant = await verifyPaymentOffline(p1, { ...ctx, merchantId: 'merch_other', isDuplicate: async () => false });
  check('wrong merchant rejected', !wrongMerchant.ok);

  const forged = { ...p1, al: { ...p1.al, amountPaisa: 9_999_999 }, tx: { ...p1.tx, txId: randomId('tx_') } };
  check('forged allowance rejected (issuer sig)', !(await verifyPaymentOffline(forged, { ...ctx, isDuplicate: async () => false })).ok);

  const over = await mkTx(150_000);
  check('over-limit rejected locally (1,000 + 1,500 > 2,000)', !(await verifyPaymentOffline(over, ctx)).ok);

  // ---- Back online: sync ----
  const s1 = await call('/api/sync/transactions', { items: [{ tx: p1.tx, sig: p1.sig }] }, cust.token);
  check('customer sync -> RECONCILED', s1.results[0].status === 'RECONCILED' && !s1.results[0].duplicate, s1);
  const s2 = await call('/api/sync/receipts', { items: [{ tx: p1.tx, sig: p1.sig, allowance: p1.al, allowanceSig: p1.alSig }] }, mer.token);
  check('merchant sync same tx -> idempotent duplicate', s2.results[0].status === 'RECONCILED' && s2.results[0].duplicate, s2);
  const s3 = await call('/api/sync/transactions', { items: [{ tx: p1.tx, sig: p1.sig }] }, cust.token);
  check('repeat customer upload -> duplicate', s3.results[0].duplicate);

  const rec = await call('/api/reconciliation');
  check('exactly one transaction recorded', rec.transactions.length === 1, rec.summary);
  check('both parties confirmed', rec.transactions[0].customerSynced && rec.transactions[0].merchantSynced);
  w = await call('/api/customer/wallet', undefined, cust.token);
  check('after settlement: balance 8,000 / reserved 1,000', w.balancePaisa === 800_000 && w.reservedPaisa === 100_000, w);
  const mp = await call('/api/merchant/profile', undefined, mer.token);
  check('merchant settled PKR 1,000 (simulated)', mp.settledBalancePaisa === 100_000, mp);

  // Conflict: same txId, different content
  const conflict = { ...p1.tx, amountPaisa: 50_000 };
  const cs = await call('/api/sync/transactions', { items: [{ tx: conflict, sig: await signCanonical(keys.privateKey, conflict) }] }, cust.token);
  check('conflicting record for same txId -> DISPUTED', cs.results[0].status === 'DISPUTED', cs);

  // Double-spend across merchants: two txs totalling more than remaining allowance
  const a = await mkTx(80_000);
  const b = await mkTx(80_000);
  const ds = await call('/api/sync/transactions', { items: [{ tx: a.tx, sig: a.sig }, { tx: b.tx, sig: b.sig }] }, cust.token);
  check('aggregate overspend detected -> second DISPUTED', ds.results[0].status === 'RECONCILED' && ds.results[1].status === 'DISPUTED', ds);

  // Bad signature to server
  const bad = await mkTx(1000);
  const bs = await call('/api/sync/transactions', { items: [{ tx: { ...bad.tx, amountPaisa: 2000 }, sig: bad.sig }] }, cust.token);
  check('server rejects invalid signature', bs.results[0].status === 'REJECTED', bs);

  await call('/api/demo/reset', {});
  console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL E2E CHECKS PASSED');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
