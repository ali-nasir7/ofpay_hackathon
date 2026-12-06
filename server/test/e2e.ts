/**
 * End-to-end test against a running server (default http://localhost:4000).
 * Uses the CLIENT's real crypto + offline verification modules (Node 22 WebCrypto).
 *   npm run test:e2e
 */
import { exportPublicJwk, generateDeviceKey, randomId, randomNonce, signCanonical } from '../../client/src/lib/crypto.ts';
import { verifyPaymentOffline } from '../../client/src/lib/verify.ts';

const BASE = process.env.API ?? 'http://localhost:4000';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin-dev-only';
let failures = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra !== undefined && !cond ? '  ' + JSON.stringify(extra) : ''}`);
  if (!cond) failures++;
};

async function raw(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const r = await fetch(BASE + path, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await r.text();
  let j: any = {};
  try { j = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, j, text };
}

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
  // ---- Admin endpoint protection ----
  check('reconciliation without token -> 401', (await raw('/api/reconciliation')).status === 401);
  check('demo reset without token -> 401', (await raw('/api/demo/reset', { method: 'POST', body: {} })).status === 401);
  check('admin login wrong password -> 401', (await raw('/api/admin/login', { body: { password: 'wrong-password' } })).status === 401);
  const admin = (await call('/api/admin/login', { password: ADMIN_PASSWORD })).token as string;
  check('admin login -> token', !!admin);
  check('forged admin token -> 401', (await raw('/api/reconciliation', { token: admin.slice(0, -2) + 'xx' })).status === 401);

  await call('/api/demo/reset', {}, admin);
  const cust = await call('/api/auth/login', { username: 'ali', password: 'demo123', role: 'customer' });
  const mer = await call('/api/auth/login', { username: 'restaurant', password: 'demo123', role: 'merchant' });
  check('logins ali/demo123 + restaurant/demo123 still work after reset', !!cust.token && !!mer.token);
  check('customer token rejected by admin endpoints', (await raw('/api/reconciliation', { token: cust.token })).status === 401
    && (await raw('/api/demo/reset', { method: 'POST', body: {}, token: mer.token })).status === 401);
  check('admin token rejected by customer endpoints', (await raw('/api/customer/wallet', { token: admin })).status === 401);
  check('admin token works for reconciliation', (await raw('/api/reconciliation', { token: admin })).status === 200);

  // ---- Docs (with and without trailing slash) ----
  const d1 = await raw('/api/docs');
  const d2 = await raw('/api/docs/');
  check('/api/docs -> 200 Swagger UI', d1.status === 200 && d1.text.includes('swagger-ui'));
  check('/api/docs/ -> 200 or redirect to /api/docs', (d2.status === 200 && d2.text.includes('swagger-ui')) || [301, 302, 307, 308].includes(d2.status));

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
  const mkTx = async (amountPaisa: number, ageMs = 0) => {
    const now = new Date(Date.now() - ageMs);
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
  check('customer sync (no merchant receipt yet) -> SYNC_PENDING hold, not settled', s1.results[0].status === 'SYNC_PENDING' && s1.results[0].settlement === 'PENDING' && !s1.results[0].duplicate, s1);
  const mp0 = await call('/api/merchant/profile', undefined, mer.token);
  check('hold does not pay the merchant', mp0.settledBalancePaisa === 0, mp0);
  const s2 = await call('/api/sync/receipts', { items: [{ tx: p1.tx, sig: p1.sig, allowance: p1.al, allowanceSig: p1.alSig }] }, mer.token);
  check('merchant receipt settles the held payment -> RECONCILED', s2.results[0].status === 'RECONCILED' && s2.results[0].settlement === 'SETTLED_SIMULATED', s2);
  const s2b = await call('/api/sync/receipts', { items: [{ tx: p1.tx, sig: p1.sig, allowance: p1.al, allowanceSig: p1.alSig }] }, mer.token);
  check('repeat merchant upload -> idempotent duplicate', s2b.results[0].status === 'RECONCILED' && s2b.results[0].duplicate, s2b);
  const s3 = await call('/api/sync/transactions', { items: [{ tx: p1.tx, sig: p1.sig }] }, cust.token);
  check('repeat customer upload -> duplicate', s3.results[0].duplicate);

  const rec = await call('/api/reconciliation', undefined, admin);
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
  check('aggregate overspend detected (holds count) -> first held, second DISPUTED', ds.results[0].status === 'SYNC_PENDING' && ds.results[1].status === 'DISPUTED', ds);
  // allowance: 2,000 = 1,000 settled (p1) + 800 held (a) -> 200 left

  // Bad signature to server
  const bad = await mkTx(1000);
  const bs = await call('/api/sync/transactions', { items: [{ tx: { ...bad.tx, amountPaisa: 2000 }, sig: bad.sig }] }, cust.token);
  check('server rejects invalid signature', bs.results[0].status === 'REJECTED', bs);

  // ---- Hold release ----
  const spent = async () => (await call('/api/reconciliation', undefined, admin)).allowances.find((x: any) => x.id === res.allowance.allowanceId).spentPaisa;
  check('allowance spent = settled + held (1,800)', (await spent()) === 180_000);
  const early = await raw('/api/transactions/release', { body: { tx: a.tx, sig: a.sig }, token: cust.token });
  check('release before QR expiry -> 409 with releasableAt', early.status === 409 && !!early.j.releasableAt, early.j);
  const disp = await raw('/api/transactions/release', { body: { tx: p1.tx, sig: p1.sig }, token: cust.token });
  check('release of a disputed (under review) payment -> 409', disp.status === 409 && disp.j.status === 'DISPUTED', disp.j);
  check('release by merchant token -> 401', (await raw('/api/transactions/release', { body: { tx: a.tx, sig: a.sig }, token: mer.token })).status === 401);
  const forgedRel = await raw('/api/transactions/release', { body: { tx: { ...a.tx, amountPaisa: 1 }, sig: a.sig }, token: cust.token });
  check('release with invalid signature -> 400', forgedRel.status === 400, forgedRel.j);

  // Expired, held payment (customer uploaded, merchant never claimed) -> release returns it to the allowance
  const old1 = await mkTx(10_000, 20 * 60_000); // signed 20 min ago, QR expired 5 min ago
  const ho = await call('/api/sync/transactions', { items: [{ tx: old1.tx, sig: old1.sig }] }, cust.token);
  check('expired payment uploaded -> held', ho.results[0].status === 'SYNC_PENDING', ho);
  check('spent includes new hold (1,900)', (await spent()) === 190_000);
  const r1 = await call('/api/transactions/release', { tx: old1.tx, sig: old1.sig }, cust.token);
  check('release expired hold -> VOIDED', r1.status === 'VOIDED' && r1.released, r1);
  check('release returned 100 to allowance (1,800)', (await spent()) === 180_000);
  const r1b = await call('/api/transactions/release', { tx: old1.tx, sig: old1.sig }, cust.token);
  check('repeat release is idempotent (no double refund)', r1b.status === 'VOIDED' && (await spent()) === 180_000);
  const cu = await call('/api/sync/transactions', { items: [{ tx: old1.tx, sig: old1.sig }] }, cust.token);
  check('customer re-upload of released payment stays VOIDED', cu.results[0].status === 'VOIDED' && (await spent()) === 180_000, cu);

  // Late merchant receipt for a released payment: settled if the allowance still covers it
  const late = await call('/api/sync/receipts', { items: [{ tx: old1.tx, sig: old1.sig }] }, mer.token);
  check('late merchant receipt after release -> RECONCILED (allowance covers it)', late.results[0].status === 'RECONCILED', late);
  check('spent re-applied (1,900)', (await spent()) === 190_000);
  const settledRel = await raw('/api/transactions/release', { body: { tx: old1.tx, sig: old1.sig }, token: cust.token });
  check('release of a merchant-settled payment -> 409 RECONCILED, nothing refunded', settledRel.status === 409 && settledRel.j.status === 'RECONCILED' && (await spent()) === 190_000, settledRel.j);

  // Never-uploaded expired payment released directly; a late receipt that no longer fits -> DISPUTED
  const old2 = await mkTx(100_000, 20 * 60_000);
  const r2 = await call('/api/transactions/release', { tx: old2.tx, sig: old2.sig }, cust.token);
  check('release of never-synced expired payment -> VOIDED, spent unchanged', r2.status === 'VOIDED' && (await spent()) === 190_000, r2);
  const late2 = await call('/api/sync/receipts', { items: [{ tx: old2.tx, sig: old2.sig }] }, mer.token);
  check('late receipt exceeding allowance after release -> DISPUTED/HELD', late2.results[0].status === 'DISPUTED' && late2.results[0].settlement === 'HELD', late2);
  check('spent unchanged by disputed receipt', (await spent()) === 190_000);

  // Accounting: customer reserved = allowance - settled; merchant settled = p1 + old1
  w = await call('/api/customer/wallet', undefined, cust.token);
  const mp2 = await call('/api/merchant/profile', undefined, mer.token);
  check('merchant settled = 1,000 + 100 (holds/releases never paid out)', mp2.settledBalancePaisa === 110_000, mp2);
  check('customer reserved = 2,000 - 1,100 settled', w.reservedPaisa === 90_000 && w.balancePaisa === 800_000, w);

  // Reset must keep accounts and credentials
  await call('/api/demo/reset', {}, admin);
  const again = await call('/api/auth/login', { username: 'ali', password: 'demo123', role: 'customer' });
  const againM = await call('/api/auth/login', { username: 'restaurant', password: 'demo123', role: 'merchant' });
  check('after reset: same account ids, logins work', again.profile.id === cust.profile.id && againM.profile.id === mer.profile.id);
  check('old customer session token still valid after reset', (await raw('/api/customer/wallet', { token: cust.token })).status === 200);
  check('device public key kept across reset', (await call('/api/customer/wallet', undefined, cust.token)).hasPublicKey === true);

  await call('/api/demo/reset', {}, admin);
  console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL E2E CHECKS PASSED');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
