/**
 * TrustLens — builds an honest, evidence-based proof model for one transaction.
 *
 * Rules:
 *  - A check is "pass"/"fail" only if it was actually performed: either re-verified now with Web Crypto,
 *    recorded at acceptance time, or reported by the backend's reconciliation result.
 *  - Anything else is "na" (no evidence on this device) or "notrun" (stage not reached yet).
 *  - The fingerprint uses the SAME canonical serialization as signing (canonicalize()).
 */
import { canonicalize, verifyCanonical } from './crypto';
import * as db from './db';
import { api, isOnline } from './net';
import type { AllowancePayload, LocalTx, Receipt, Session, TxPayload } from './types';

export type StageState = 'done' | 'current' | 'failed' | 'pending' | 'unknown';
export interface Stage {
  key: string;
  title: string;
  state: StageState;
  at?: string;
  detail: string;
}

export type CheckState = 'pass' | 'fail' | 'na' | 'notrun';
export interface ProofCheck {
  label: string;
  state: CheckState;
  source: string;
  detail?: string;
}

export interface ServerTx {
  id: string;
  status: 'RECONCILED' | 'REJECTED' | 'DISPUTED' | 'SYNC_PENDING' | 'VOIDED';
  settlement: string;
  reason?: string | null;
  customerSynced: boolean;
  merchantSynced: boolean;
  createdAt: string;
  updatedAt: string;
  merchantId: string;
  customerId: string;
}
export interface SyncEvent { txId: string; source: 'CUSTOMER' | 'MERCHANT'; result: string; detail?: string | null; createdAt: string }

export type Viewer = 'customer' | 'merchant' | 'admin';

export interface ProofModel {
  viewer: Viewer;
  tx: TxPayload;
  sigPreview: string;
  headline: string; // status key for the badge
  settlement?: string;
  reason?: string;
  merchantName?: string;
  stages: Stage[];
  checks: ProofCheck[];
  server?: ServerTx;
  serverLookup: 'found' | 'not-found' | 'offline' | 'unavailable';
}

/* ---------------------------------------------------------------- fingerprint */

export async function txFingerprint(tx: TxPayload): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalize(tx)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------------------------------------------------------------- backend outcome mapping */

// Mirrors the order of checks in server/src/reconcile.ts: a rejection at step N means steps < N passed
// and steps > N were not performed.
const SERVER_STEPS = ['allowance', 'customerSig', 'binding', 'merchant', 'window', 'amount'] as const;
type ServerStep = (typeof SERVER_STEPS)[number];
const REASON_STEP: Record<string, ServerStep> = {
  'Unknown allowance': 'allowance',
  'Presented allowance does not match issued allowance': 'allowance',
  'Invalid customer signature': 'customerSig',
  'Customer/allowance mismatch': 'binding',
  'Unknown merchant': 'merchant',
  'Transaction created outside allowance validity window': 'window',
  'Invalid expiry': 'window',
  'Aggregate spending exceeds allowance (possible double-spend)': 'amount',
  'Merchant receipt arrived after the customer released the hold; allowance no longer covers it': 'amount',
};
const CONFLICT_REASON = 'Conflicting record for same transaction ID';

function serverStepState(server: ServerTx | undefined, step: ServerStep): CheckState {
  if (!server) return 'notrun';
  // A hold (SYNC_PENDING) is only placed after every backend check passed.
  if (server.status === 'RECONCILED' || server.status === 'SYNC_PENDING') return 'pass';
  // A release verifies the customer's signature and allowance binding; time/amount checks are not re-run.
  if (server.status === 'VOIDED') return step === 'allowance' || step === 'customerSig' || step === 'binding' ? 'pass' : 'na';
  if (server.reason === CONFLICT_REASON) return 'na'; // original outcome was superseded by the conflict flag
  const failed = server.reason ? REASON_STEP[server.reason] : undefined;
  if (!failed) return 'na';
  const i = SERVER_STEPS.indexOf(step);
  const f = SERVER_STEPS.indexOf(failed);
  return i < f ? 'pass' : i === f ? 'fail' : 'notrun';
}

function duplicateServerState(server?: ServerTx): CheckState {
  if (!server) return 'notrun';
  return server.reason === CONFLICT_REASON ? 'fail' : 'pass';
}

/* ---------------------------------------------------------------- stage builder */

interface StageInput {
  createdAt?: string;
  signedAt: string;
  customerSigOk?: boolean;
  merchantVerified: { state: StageState; at?: string; detail: string };
  uploadedAt?: string; // when the record reached the backend (or this device's sync time)
  server?: ServerTx;
  serverAt?: string;
}

function buildStages(i: StageInput): Stage[] {
  const s = i.server;
  const held = s?.status === 'SYNC_PENDING';
  const voided = s?.status === 'VOIDED';
  const failed = s && s.status !== 'RECONCILED' && !held && !voided;
  return [
    {
      key: 'created', title: 'Payment created', state: 'done', at: i.createdAt ?? i.signedAt,
      detail: 'Customer wallet built the canonical payload: amount (integer paisa), merchant, allowance, nonce and expiry.',
    },
    {
      key: 'signed', title: 'Customer authorized & signed', state: i.customerSigOk === false ? 'failed' : 'done', at: i.signedAt,
      detail: i.customerSigOk === false
        ? 'The signature does not match the customer key bound to the allowance.'
        : 'Signed on the customer device with a non-extractable ECDSA P-256 key. The private key never left the device.',
    },
    { key: 'merchant', title: 'Merchant verified offline', ...i.merchantVerified },
    {
      key: 'await', title: 'Awaiting synchronization',
      state: s || i.uploadedAt ? 'done' : 'current',
      at: i.uploadedAt,
      detail: s || i.uploadedAt ? 'Record uploaded to the backend for reconciliation.' : 'Stored on the device. It will upload automatically when the device is online.',
    },
    {
      key: 'reconcile', title: 'Backend reconciliation',
      state: s ? (failed ? 'failed' : 'done') : 'pending',
      at: s ? i.serverAt ?? s.createdAt : undefined,
      detail: s
        ? failed ? `Backend re-verification flagged this record: ${s.reason ?? s.status}.`
          : held ? 'Backend re-verified the customer’s record and placed a hold on the amount. Settlement waits for the merchant’s receipt.'
          : voided ? 'Backend verified the customer’s signature and recorded the release of the hold.'
          : 'Backend re-verified signatures, allowance binding, validity window, duplicates and aggregate spend.'
        : 'Not reached yet.',
    },
    {
      key: 'final', title: 'Synchronized & reconciled',
      state: s ? (s.status === 'RECONCILED' ? 'done' : held ? 'current' : 'failed') : 'pending',
      at: s?.status === 'RECONCILED' ? s.updatedAt : undefined,
      detail: s
        ? s.status === 'RECONCILED' ? `Reconciled. Settlement: ${s.settlement === 'SETTLED_SIMULATED' ? 'simulated settlement completed (no real bank)' : s.settlement}.`
          : held ? 'Amount on hold — not settled until the merchant’s receipt reaches the backend.'
          : voided ? 'Released — not settled. No merchant claimed this payment before it expired; the amount returned to the allowance.'
          : s.status === 'DISPUTED' ? 'Conflict detected — held for review, not settled.' : 'Rejected — not settled.'
        : 'Only shown as complete once the backend confirms reconciliation.',
    },
  ];
}

/* ---------------------------------------------------------------- helpers */

async function lookupServerTx(s: Session, txId: string): Promise<{ server?: ServerTx; lookup: ProofModel['serverLookup'] }> {
  if (!isOnline()) return { lookup: 'offline' };
  try {
    const list = await api<ServerTx[]>('/api/transactions', { token: s.token });
    const server = list.find((t) => t.id === txId);
    return { server, lookup: server ? 'found' : 'not-found' };
  } catch {
    return { lookup: 'unavailable' };
  }
}

async function issuerKey(): Promise<{ kid: string; jwk: any } | undefined> {
  const cached = await db.getIssuerKeyCache();
  if (cached) return cached;
  if (!isOnline()) return undefined;
  try {
    return await api('/api/issuer/public-key');
  } catch {
    return undefined;
  }
}

const sigPreview = (sig: string) => `${sig.slice(0, 10)}…${sig.slice(-6)}`;
const LIVE = 'Re-verified now on this device (Web Crypto)';

/* ---------------------------------------------------------------- customer */

export async function proofForCustomer(s: Session, t: LocalTx): Promise<ProofModel> {
  const tx = t.tx;
  const allowance = (await db.getAllowances()).find((a) => a.allowance.allowanceId === tx.allowanceId);
  const al: AllowancePayload | undefined = allowance?.allowance;
  const [{ server, lookup }, issuer] = await Promise.all([lookupServerTx(s, t.txId), issuerKey()]);

  const custOk = al ? await verifyCanonical(al.customerPubKey, tx, t.sig) : undefined;
  const issuerOk = al && issuer && al.kid === issuer.kid ? await verifyCanonical(issuer.jwk, al, allowance!.issuerSig) : undefined;
  const status = server?.status ?? (t.syncedAt ? t.status : undefined);

  const checks: ProofCheck[] = [
    custOk === undefined
      ? { label: 'Customer signature', state: 'na', source: 'Allowance not found on this device' }
      : { label: 'Customer signature', state: custOk ? 'pass' : 'fail', source: LIVE, detail: 'ECDSA P-256 / SHA-256 over the canonical payload' },
    issuerOk === undefined
      ? { label: 'Issuer allowance credential', state: 'na', source: issuer ? 'Issuer key does not match allowance key id' : 'Issuer public key not available offline on this device' }
      : { label: 'Issuer allowance credential', state: issuerOk ? 'pass' : 'fail', source: LIVE, detail: `Allowance ${tx.allowanceId.slice(0, 14)}… signed by ${al!.kid}` },
    { label: 'Merchant identity', state: serverStepState(server, 'merchant'), source: server ? 'Backend reconciliation' : 'Checked by the merchant device; not visible here until sync', detail: tx.merchantId },
    { label: 'Transaction expiry / validity window', state: serverStepState(server, 'window'), source: server ? 'Backend reconciliation' : 'Checked by the merchant device; not visible here until sync', detail: `Expires ${new Date(tx.expiry).toLocaleString()}` },
    server
      ? { label: 'Amount & allowance limit', state: serverStepState(server, 'amount'), source: 'Backend aggregate spend check' }
      : { label: 'Amount & allowance limit', state: 'pass', source: 'Wallet limit check before signing', detail: 'Payment is only signed when the remaining local allowance covers it' },
    { label: 'Duplicate transaction check', state: duplicateServerState(server), source: server ? 'Backend idempotency check' : 'Performed at sync' },
    syncCheck(server, lookup, !!t.syncedAt),
  ];

  const merchantVerified: StageInput['merchantVerified'] = server?.merchantSynced
    ? { state: 'done', detail: 'Confirmed: the merchant uploaded a receipt for this transaction, which its app only stores after passing offline verification.' }
    : server
      ? { state: 'pending', detail: 'The backend has not received the merchant’s receipt yet.' }
      : { state: 'unknown', detail: 'Happens on the merchant device. Not visible from the customer wallet until records sync.' };

  return {
    viewer: 'customer', tx, sigPreview: sigPreview(t.sig), merchantName: t.merchantName,
    headline: status === 'SYNC_PENDING' && t.syncedAt ? 'AWAITING_MERCHANT' : status ?? 'SYNC_PENDING', settlement: server?.settlement ?? (t.syncedAt ? t.settlement : 'PENDING'),
    reason: server?.reason ?? t.reason, server, serverLookup: lookup, checks,
    stages: buildStages({ createdAt: t.createdAt, signedAt: tx.timestamp, customerSigOk: custOk, merchantVerified, uploadedAt: t.syncedAt, server }),
  };
}

/* ---------------------------------------------------------------- merchant */

const STORED: Record<string, string[]> = {
  'Customer signature': ['Customer signature on transaction'],
  'Issuer allowance credential': ['Issuer key trusted', 'Issuer signature on allowance'],
  'Merchant identity': ['Addressed to this merchant'],
  'Transaction expiry / validity window': ['Transaction not expired', 'Allowance not expired'],
  'Amount & allowance limit': ['Amount valid', 'Within allowance limit', 'Customer key bound to allowance', 'Allowance ID matches'],
  'Duplicate transaction check': ['Not a duplicate (local)'],
};

export async function proofForMerchant(s: Session, r: Receipt): Promise<ProofModel> {
  const tx = r.tx;
  const [{ server, lookup }, issuer] = await Promise.all([lookupServerTx(s, r.txId), db.getIssuerKeyCache()]);
  const at = new Date(r.verifiedAt).toLocaleString();

  const fromStored = (label: string): ProofCheck | undefined => {
    if (!r.checks) return undefined;
    const rel = r.checks.filter((c) => STORED[label].includes(c.label));
    if (!rel.length) return undefined;
    const ok = rel.every((c) => c.ok);
    return { label, state: ok ? 'pass' : 'fail', source: `Verified offline at acceptance · ${at}`, detail: rel.map((c) => c.detail).filter(Boolean).join(' · ') || undefined };
  };

  // Time-independent checks can always be re-verified live from the receipt contents.
  const custOk = await verifyCanonical(r.al.customerPubKey, tx, r.sig);
  const issuerOk = issuer && r.al.kid === issuer.kid ? await verifyCanonical(issuer.jwk, r.al, r.alSig) : undefined;

  const checks: ProofCheck[] = [
    fromStored('Customer signature') ?? { label: 'Customer signature', state: custOk ? 'pass' : 'fail', source: LIVE },
    fromStored('Issuer allowance credential') ?? (issuerOk === undefined
      ? { label: 'Issuer allowance credential', state: 'na', source: 'Issuer key not cached' }
      : { label: 'Issuer allowance credential', state: issuerOk ? 'pass' : 'fail', source: LIVE }),
    fromStored('Merchant identity') ?? { label: 'Merchant identity', state: tx.merchantId === s.profile.id ? 'pass' : 'fail', source: LIVE, detail: tx.merchantId },
    fromStored('Transaction expiry / validity window') ?? { label: 'Transaction expiry / validity window', state: 'na', source: 'Not recorded (receipt predates TrustLens)' },
    fromStored('Amount & allowance limit') ?? { label: 'Amount & allowance limit', state: 'na', source: 'Not recorded (receipt predates TrustLens)' },
    fromStored('Duplicate transaction check') ?? { label: 'Duplicate transaction check', state: 'na', source: 'Not recorded (receipt predates TrustLens)' },
    syncCheck(server, lookup, !!r.syncedAt),
  ];
  // Live re-verification is shown alongside the stored result when they're both available.
  if (r.checks) {
    checks[0] = { ...checks[0], detail: `${checks[0].detail ? checks[0].detail + ' · ' : ''}re-verified now: ${custOk ? 'valid' : 'INVALID'}` };
    if (issuerOk !== undefined) checks[1] = { ...checks[1], detail: `${checks[1].detail ? checks[1].detail + ' · ' : ''}re-verified now: ${issuerOk ? 'valid' : 'INVALID'}` };
  }

  return {
    viewer: 'merchant', tx, sigPreview: sigPreview(r.sig),
    headline: server?.status ?? (r.syncedAt ? r.status : 'OFFLINE_VERIFIED'),
    settlement: server?.settlement ?? r.settlement, reason: server?.reason ?? r.reason, server, serverLookup: lookup, checks,
    stages: buildStages({
      signedAt: tx.timestamp, customerSigOk: custOk, server, uploadedAt: r.syncedAt,
      merchantVerified: { state: 'done', at: r.verifiedAt, detail: 'This device verified the issuer and customer signatures, merchant ID, expiry, allowance limit and duplicates — with no network request.' },
    }),
  };
}

/* ---------------------------------------------------------------- admin */

export function proofForAdmin(t: ServerTx & { payload: TxPayload; signature: string }, events: SyncEvent[]): ProofModel {
  const ev = events.filter((e) => e.txId === t.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const firstUpload = ev[0]?.createdAt ?? t.createdAt;
  const merchantEv = ev.find((e) => e.source === 'MERCHANT');
  const step = (st: ServerStep) => serverStepState(t, st);
  const SRC = 'Backend reconciliation';

  const checks: ProofCheck[] = [
    { label: 'Customer signature', state: step('customerSig'), source: SRC, detail: 'Verified against the key bound in the issued allowance' },
    { label: 'Issuer allowance credential', state: step('allowance'), source: SRC, detail: 'Matched against the allowance record issued and signed by the backend' },
    { label: 'Merchant identity', state: step('merchant'), source: SRC, detail: t.merchantId },
    { label: 'Transaction expiry / validity window', state: step('window'), source: SRC },
    { label: 'Amount & allowance limit', state: step('amount'), source: 'Backend aggregate spend check' },
    { label: 'Duplicate transaction check', state: duplicateServerState(t), source: 'Backend idempotency check' },
    syncCheck(t, 'found', true),
  ];

  return {
    viewer: 'admin', tx: t.payload, sigPreview: sigPreview(t.signature),
    headline: t.status === 'SYNC_PENDING' ? 'AWAITING_MERCHANT' : t.status, settlement: t.settlement, reason: t.reason ?? undefined, server: t, serverLookup: 'found', checks,
    stages: buildStages({
      signedAt: t.payload.timestamp, server: t, uploadedAt: firstUpload, serverAt: t.createdAt,
      merchantVerified: t.merchantSynced
        ? { state: 'done', at: merchantEv?.createdAt, detail: `Merchant uploaded its offline-verified receipt${merchantEv ? ' (time shown is when it reached the backend)' : ''}.` }
        : { state: 'pending', detail: 'No merchant receipt received yet.' },
    }),
  };
}

function syncCheck(server: ServerTx | undefined, lookup: ProofModel['serverLookup'], syncedLocally: boolean): ProofCheck {
  if (server) {
    const both = server.customerSynced && server.merchantSynced;
    return {
      label: 'Synchronization & reconciliation',
      state: server.status === 'RECONCILED' ? 'pass' : server.status === 'SYNC_PENDING' ? 'notrun' : server.status === 'VOIDED' ? 'na' : 'fail',
      source: 'Backend record',
      detail: `${server.status}${server.reason ? ' — ' + server.reason : ''} · customer ${server.customerSynced ? '✓' : '—'} / merchant ${server.merchantSynced ? '✓' : '—'}${both ? ' (both confirmed)' : ''}`,
    };
  }
  const why = lookup === 'offline' ? 'Offline — backend status not checked' : lookup === 'unavailable' ? 'Backend unreachable' : syncedLocally ? 'Uploaded; backend record not found' : 'Not synced yet';
  return { label: 'Synchronization & reconciliation', state: 'notrun', source: why };
}
