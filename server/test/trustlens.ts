/**
 * TrustLens integration test — drives the REAL client libraries (customer wallet, merchant POS, proof builder)
 * against a running backend, with an in-memory IndexedDB. Resets demo data at start and end.
 *   API=http://localhost:4000 npx tsx test/trustlens.ts
 */
import 'fake-indexeddb/auto';
import crypto from 'node:crypto';

const BASE = process.env.API ?? 'http://localhost:4000';
// Minimal browser globals used by client/src/lib/net.ts
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => store.set(k, String(v)),
  removeItem: (k: string) => store.delete(k),
};
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
store.set('offlinepay:apiBase', BASE);

const { api, setSimulatedOffline } = await import('../../client/src/lib/net.ts');
const db = await import('../../client/src/lib/db.ts');
const cust = await import('../../client/src/lib/customer.ts');
const mer = await import('../../client/src/lib/merchant.ts');
const { proofForAdmin, proofForCustomer, proofForMerchant, txFingerprint } = await import('../../client/src/lib/proof.ts');
const { canonicalize } = await import('../../client/src/lib/crypto.ts');

let failures = 0;
const check = (name: string, cond: boolean, extra?: unknown) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && extra !== undefined ? '  ' + JSON.stringify(extra) : ''}`);
  if (!cond) failures++;
};
const stage = (p: any, key: string) => p.stages.find((s: any) => s.key === key).state;
const chk = (p: any, label: string) => p.checks.find((c: any) => c.label.startsWith(label)).state;

await api('/api/demo/reset', { method: 'POST', body: {} });
const cs = await api('/api/auth/login', { body: { username: 'ali', password: 'demo123', role: 'customer' } });
const ms = await api('/api/auth/login', { body: { username: 'restaurant', password: 'demo123', role: 'merchant' } });
await db.setSession(cs);
await db.setSession(ms);

// Customer reserves; merchant provisions issuer key (both online)
await cust.reserveAllowance(cs, 200_000);
await mer.provisionIssuerKey();

// ---------- 1. Newly created transaction (customer, not yet synced) ----------
const req = mer.makeRequest(ms);
const qr = await cust.createPayment(req, 100_000, cs.profile.id);
let t = (await db.listTxs()).find((x) => x.txId === qr.tx.txId)!;
let p = await proofForCustomer(cs, t);
check('[new] headline is SYNC_PENDING', p.headline === 'SYNC_PENDING', p.headline);
check('[new] created + signed stages done', stage(p, 'created') === 'done' && stage(p, 'signed') === 'done');
check('[new] merchant stage not claimed (unknown)', stage(p, 'merchant') === 'unknown');
check('[new] awaiting sync is current, later stages pending', stage(p, 'await') === 'current' && stage(p, 'reconcile') === 'pending' && stage(p, 'final') === 'pending');
check('[new] customer signature re-verified', chk(p, 'Customer signature') === 'pass');
check('[new] issuer credential re-verified', chk(p, 'Issuer allowance') === 'pass');
check('[new] merchant identity NOT fabricated', chk(p, 'Merchant identity') === 'notrun');
check('[new] duplicate check NOT fabricated', chk(p, 'Duplicate') === 'notrun');
check('[new] server lookup: not found', p.serverLookup === 'not-found', p.serverLookup);

// Fingerprint equals SHA-256 of the same canonical serialization used for signing
const fp = await txFingerprint(qr.tx);
check('fingerprint matches node sha256(canonicalize(tx))', fp === crypto.createHash('sha256').update(canonicalize(qr.tx)).digest('hex'));
check('fingerprint is 64 hex chars', /^[0-9a-f]{64}$/.test(fp));

// ---------- 2. Offline-verified receipt (merchant, offline, not yet synced) ----------
setSimulatedOffline(true);
const v = await mer.verifyAndStore(ms, qr);
check('[offline] merchant verification ok', v.ok);
let r = (await db.getReceipt(qr.tx.txId))!;
check('[offline] receipt stores acceptance checks', Array.isArray(r.checks) && r.checks!.length === 12);
p = await proofForMerchant(ms, r);
check('[offline] headline OFFLINE_VERIFIED', p.headline === 'OFFLINE_VERIFIED', p.headline);
check('[offline] merchant stage done with timestamp', stage(p, 'merchant') === 'done' && !!p.stages.find((s: any) => s.key === 'merchant')!.at);
check('[offline] all 6 verification checks pass from stored results', p.checks.slice(0, 6).every((c: any) => c.state === 'pass'), p.checks);
check('[offline] sync check not run, lookup offline', chk(p, 'Synchronization') === 'notrun' && p.serverLookup === 'offline');
check('[offline] reconciliation not claimed', stage(p, 'reconcile') === 'pending' && stage(p, 'final') === 'pending');
const pc = await proofForCustomer(cs, t);
check('[offline] customer view: merchant/expiry not fabricated', chk(pc, 'Merchant identity') === 'notrun' && chk(pc, 'Transaction expiry') === 'notrun');
setSimulatedOffline(false);

// Legacy receipt (created before TrustLens, no stored checks): time-bound checks must be "na", signatures re-verified live
const legacy = await proofForMerchant(ms, { ...r, checks: undefined });
check('[legacy] signatures re-verified live', chk(legacy, 'Customer signature') === 'pass' && chk(legacy, 'Issuer allowance') === 'pass' && chk(legacy, 'Merchant identity') === 'pass');
check('[legacy] unrecorded checks shown as not available', ['Transaction expiry', 'Amount', 'Duplicate'].every((l) => chk(legacy, l) === 'na'));

// ---------- 3. Pending sync on one side, then synchronized ----------
await mer.syncMerchant(ms);
r = (await db.getReceipt(qr.tx.txId))!;
p = await proofForMerchant(ms, r);
check('[synced] merchant headline RECONCILED', p.headline === 'RECONCILED', p.headline);
check('[synced] all stages done', p.stages.every((s: any) => s.state === 'done'), p.stages.map((s: any) => s.state));
check('[synced] sync check pass', chk(p, 'Synchronization') === 'pass');
t = (await db.listTxs()).find((x) => x.txId === qr.tx.txId)!;
p = await proofForCustomer(cs, t);
check('[synced] customer sees merchant verification via server receipt', stage(p, 'merchant') === 'done');
check('[synced] customer: backend checks now confirmed', ['Merchant identity', 'Transaction expiry', 'Amount', 'Duplicate'].every((l) => chk(p, l) === 'pass'));
check('[synced] customer upload stage still awaiting own sync? no — server has record', stage(p, 'await') === 'done');
await cust.syncCustomer(cs);

// ---------- 4. Rejected transaction (bad signature) via admin view ----------
const bad = await cust.createPayment(req, 1_000, cs.profile.id);
const forged = { ...bad.tx, amountPaisa: 2_000 };
const res = await api('/api/sync/transactions', { token: cs.token, body: { items: [{ tx: forged, sig: bad.sig }] } });
check('[rejected] server rejected forged tx', res.results[0].status === 'REJECTED');
// ---------- 5. Conflict (aggregate overspend) ----------
const o1 = await (async () => { const a = await cust.createPayment(req, 50_000, cs.profile.id); return a; })();
const allowances = await db.getAllowances();
allowances[0].spentPaisa = 0; // simulate a second device/state bypass to force an overspend
await db.setAllowances(allowances);
const o2 = await cust.createPayment(req, 100_000, cs.profile.id);
const os = await api('/api/sync/transactions', { token: cs.token, body: { items: [{ tx: o1.tx, sig: o1.sig }, { tx: o2.tx, sig: o2.sig }] } });

const rec = await api('/api/reconciliation');
const find = (id: string) => rec.transactions.find((x: any) => x.id === id);
const pr = proofForAdmin(find(bad.tx.txId), rec.events);
check('[admin rejected] headline REJECTED, final stage failed', pr.headline === 'REJECTED' && stage(pr, 'final') === 'failed');
check('[admin rejected] issuer credential passed before failure', chk(pr, 'Issuer allowance') === 'pass');
check('[admin rejected] customer signature FAILED', chk(pr, 'Customer signature') === 'fail');
check('[admin rejected] later checks NOT RUN (not fabricated)', ['Merchant identity', 'Transaction expiry', 'Amount'].every((l) => chk(pr, l) === 'notrun'));
const disputed = [o1, o2].map((x) => find(x.tx.txId)).find((x: any) => x?.status === 'DISPUTED');
check('[admin conflict] overspend produced a DISPUTED record', !!disputed, os.results);
if (disputed) {
  const pd = proofForAdmin(disputed, rec.events);
  check('[admin conflict] amount check failed, earlier checks pass', chk(pd, 'Amount') === 'fail' && chk(pd, 'Customer signature') === 'pass' && chk(pd, 'Merchant identity') === 'pass');
  check('[admin conflict] merchant stage pending (no receipt)', stage(pd, 'merchant') === 'pending');
}
const pok = proofForAdmin(find(qr.tx.txId), rec.events);
check('[admin reconciled] every check pass, every stage done', pok.checks.every((c) => c.state === 'pass') && pok.stages.every((s) => s.state === 'done'));

await api('/api/demo/reset', { method: 'POST', body: {} });
console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL TRUSTLENS CHECKS PASSED');
process.exit(failures ? 1 : 0);
