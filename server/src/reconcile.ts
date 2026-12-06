import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { canonicalize, sha256, verifyEcdsa, type EcPublicJwk } from './crypto.js';

export const TxPayloadSchema = z.object({
  v: z.literal(1),
  txId: z.string().min(8).max(64),
  allowanceId: z.string().min(4).max(64),
  customerId: z.string().min(1).max(64),
  merchantId: z.string().min(1).max(64),
  requestId: z.string().max(64).optional(),
  amountPaisa: z.number().int().positive().max(1e13),
  currency: z.literal('PKR'),
  nonce: z.string().min(8).max(64),
  timestamp: z.string().datetime(),
  expiry: z.string().datetime(),
});
export type TxPayload = z.infer<typeof TxPayloadSchema>;

export const SyncItemSchema = z.object({
  tx: TxPayloadSchema,
  sig: z.string().min(40).max(200),
  allowance: z.record(z.any()).optional(),
  allowanceSig: z.string().optional(),
});
export type SyncItem = z.infer<typeof SyncItemSchema>;

export type Source = 'CUSTOMER' | 'MERCHANT';

export interface SyncResult {
  txId: string;
  status: 'RECONCILED' | 'REJECTED' | 'DISPUTED' | 'SYNC_PENDING' | 'VOIDED';
  settlement: string;
  duplicate: boolean;
  reason?: string;
}

// Device clocks drift; spending is bounded by the allowance amount, so time checks are lenient.
const CLOCK_SKEW_MS = 30 * 60 * 1000;
/** A hold can be released this long after the payment QR expired (merchants reject expired QRs offline). */
export const RELEASE_GRACE_MS = 2 * 60 * 1000;
export const RELEASE_REASON = 'Released by customer: payment was not accepted by the merchant before it expired';
export const LATE_RECEIPT_REASON = 'Merchant receipt arrived after the customer released the hold; allowance no longer covers it';

/*
 * Settlement model
 *  - The MERCHANT receipt is the claim that settles funds (simulated): reserved -> merchant.
 *  - A CUSTOMER upload without a merchant receipt only places a HOLD (status SYNC_PENDING): the amount counts
 *    against the allowance (so double-spend detection is unchanged) but nothing is paid out yet.
 *  - allowance.spentPaisa = settled + held amounts. Releasing a hold (after expiry) gives the amount back to the allowance.
 */

/**
 * Idempotent server-side re-verification + reconciliation of one offline transaction.
 * Runs inside a DB transaction with a row lock on the allowance so aggregate spend checks are race-free.
 */
export async function reconcileItem(
  prisma: PrismaClient,
  item: SyncItem,
  source: Source,
  actorId: string,
): Promise<SyncResult> {
  const { tx, sig } = item;
  const payloadStr = canonicalize(tx);
  const payloadHash = sha256(payloadStr + '|' + sig);

  if (source === 'CUSTOMER' && tx.customerId !== actorId) {
    return { txId: tx.txId, status: 'REJECTED', settlement: 'NONE', duplicate: false, reason: 'Transaction belongs to another customer' };
  }
  if (source === 'MERCHANT' && tx.merchantId !== actorId) {
    return { txId: tx.txId, status: 'REJECTED', settlement: 'NONE', duplicate: false, reason: 'Receipt belongs to another merchant' };
  }

  return prisma.$transaction(
    async (db) => {
      const log = (result: string, detail?: string) =>
        db.syncEvent.create({ data: { txId: tx.txId, source, result, detail } });
      const flag = source === 'CUSTOMER' ? { customerSynced: true } : { merchantSynced: true };

      // Lock the allowance row (if it exists) to serialise aggregate checks.
      await db.$queryRaw`SELECT id FROM "Allowance" WHERE id = ${tx.allowanceId} FOR UPDATE`;

      // 1. Idempotency / conflict detection
      const existing = await db.transaction.findUnique({ where: { id: tx.txId } });
      if (existing) {
        const amount = BigInt(tx.amountPaisa);
        // Merchant receipt for a payment the customer already uploaded (held): settle it now.
        if (existing.payloadHash === payloadHash && source === 'MERCHANT' && existing.status === 'SYNC_PENDING') {
          await db.customer.update({ where: { id: existing.customerId }, data: { reservedPaisa: { decrement: amount } } });
          await db.merchant.update({ where: { id: existing.merchantId }, data: { settledBalancePaisa: { increment: amount } } });
          await db.transaction.update({ where: { id: tx.txId }, data: { ...flag, status: 'RECONCILED', settlement: 'SETTLED_SIMULATED', reason: null } });
          await log('RECONCILED', 'Merchant receipt matched customer-held payment');
          return { txId: tx.txId, status: 'RECONCILED', settlement: 'SETTLED_SIMULATED', duplicate: false };
        }
        // Merchant receipt for a payment the customer released (merchant accepted before expiry but synced late).
        if (existing.payloadHash === payloadHash && source === 'MERCHANT' && existing.status === 'VOIDED') {
          const al = await db.allowance.findUnique({ where: { id: existing.allowanceId } });
          if (al && al.spentPaisa + amount <= al.amountPaisa) {
            await db.allowance.update({ where: { id: al.id }, data: { spentPaisa: { increment: amount } } });
            await db.customer.update({ where: { id: existing.customerId }, data: { reservedPaisa: { decrement: amount } } });
            await db.merchant.update({ where: { id: existing.merchantId }, data: { settledBalancePaisa: { increment: amount } } });
            await db.transaction.update({ where: { id: tx.txId }, data: { ...flag, status: 'RECONCILED', settlement: 'SETTLED_SIMULATED', reason: null } });
            await log('RECONCILED', 'Late merchant receipt after customer release; allowance still covered it');
            return { txId: tx.txId, status: 'RECONCILED', settlement: 'SETTLED_SIMULATED', duplicate: false };
          }
          await db.transaction.update({ where: { id: tx.txId }, data: { ...flag, status: 'DISPUTED', settlement: 'HELD', reason: LATE_RECEIPT_REASON } });
          await log('DISPUTED', LATE_RECEIPT_REASON);
          return { txId: tx.txId, status: 'DISPUTED', settlement: 'HELD', duplicate: false, reason: LATE_RECEIPT_REASON };
        }
        if (existing.payloadHash === payloadHash) {
          await db.transaction.update({ where: { id: tx.txId }, data: flag });
          await log('DUPLICATE_IGNORED', 'Identical record already synced');
          return { txId: tx.txId, status: existing.status as SyncResult['status'], settlement: existing.settlement, duplicate: true, reason: existing.reason ?? undefined };
        }
        const reason = 'Conflicting record for same transaction ID';
        await db.transaction.update({ where: { id: tx.txId }, data: { ...flag, status: 'DISPUTED', reason } });
        await log('DISPUTED', reason);
        return { txId: tx.txId, status: 'DISPUTED', settlement: existing.settlement, duplicate: true, reason };
      }

      const store = async (status: SyncResult['status'], settlement: string, reason?: string) => {
        await db.transaction.create({
          data: {
            id: tx.txId,
            allowanceId: tx.allowanceId,
            customerId: tx.customerId,
            merchantId: tx.merchantId,
            amountPaisa: BigInt(tx.amountPaisa),
            currency: tx.currency,
            nonce: tx.nonce,
            txTimestamp: new Date(tx.timestamp),
            txExpiry: new Date(tx.expiry),
            payload: tx as unknown as Prisma.InputJsonValue,
            payloadHash,
            signature: sig,
            status,
            settlement,
            reason,
            ...flag,
          },
        });
        await log(status, reason);
        return { txId: tx.txId, status, settlement, duplicate: false, reason };
      };

      // 2. Allowance must be one we issued
      const allowance = await db.allowance.findUnique({ where: { id: tx.allowanceId } });
      if (!allowance) return store('REJECTED', 'NONE', 'Unknown allowance');

      if (item.allowance) {
        if (canonicalize(item.allowance) !== canonicalize(allowance.payload) || item.allowanceSig !== allowance.issuerSig) {
          return store('REJECTED', 'NONE', 'Presented allowance does not match issued allowance');
        }
      }

      // 3. Customer signature, using the key bound into the allowance
      const al = allowance.payload as any;
      if (!verifyEcdsa(al.customerPubKey as EcPublicJwk, payloadStr, sig)) {
        return store('REJECTED', 'NONE', 'Invalid customer signature');
      }

      // 4. Field checks
      if (tx.customerId !== allowance.customerId) return store('REJECTED', 'NONE', 'Customer/allowance mismatch');
      const merchant = await db.merchant.findUnique({ where: { id: tx.merchantId } });
      if (!merchant) return store('REJECTED', 'NONE', 'Unknown merchant');
      const ts = new Date(tx.timestamp).getTime();
      if (ts > allowance.expiresAt.getTime() + CLOCK_SKEW_MS || ts < allowance.issuedAt.getTime() - CLOCK_SKEW_MS) {
        return store('REJECTED', 'NONE', 'Transaction created outside allowance validity window');
      }
      if (new Date(tx.expiry).getTime() < ts) return store('REJECTED', 'NONE', 'Invalid expiry');

      // 5. Aggregate spend against allowance (detects offline double-spend / overspend)
      const amount = BigInt(tx.amountPaisa);
      if (allowance.spentPaisa + amount > allowance.amountPaisa) {
        return store('DISPUTED', 'HELD', 'Aggregate spending exceeds allowance (possible double-spend)');
      }

      // 6a. Customer upload without a merchant receipt: hold only (counts against the allowance, nothing paid out).
      await db.allowance.update({ where: { id: allowance.id }, data: { spentPaisa: { increment: amount } } });
      if (source === 'CUSTOMER') return store('SYNC_PENDING', 'PENDING');

      // 6b. Merchant receipt: simulated settlement, move reserved funds to merchant
      await db.customer.update({ where: { id: allowance.customerId }, data: { reservedPaisa: { decrement: amount } } });
      await db.merchant.update({ where: { id: merchant.id }, data: { settledBalancePaisa: { increment: amount } } });
      return store('RECONCILED', 'SETTLED_SIMULATED');
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 },
  );
}

export interface ReleaseResult {
  httpStatus: number;
  body: { txId: string; status?: string; settlement?: string; reason?: string | null; released: boolean; error?: string; releasableAt?: string };
}

/**
 * Customer-initiated release of a payment hold. Only allowed once the payment QR has expired (+ grace), because a
 * merchant can no longer accept it offline. If a merchant receipt arrives later anyway, it is settled when the
 * allowance still covers it, otherwise flagged DISPUTED (see reconcileItem).
 */
export async function releaseHold(prisma: PrismaClient, item: Pick<SyncItem, 'tx' | 'sig'>, customerId: string): Promise<ReleaseResult> {
  const { tx, sig } = item;
  const fail = (httpStatus: number, error: string, extra: Partial<ReleaseResult['body']> = {}): ReleaseResult =>
    ({ httpStatus, body: { txId: tx.txId, released: false, error, ...extra } });
  if (tx.customerId !== customerId) return fail(403, 'Transaction belongs to another customer');
  const payloadStr = canonicalize(tx);
  const payloadHash = sha256(payloadStr + '|' + sig);

  return prisma.$transaction(
    async (db) => {
      await db.$queryRaw`SELECT id FROM "Allowance" WHERE id = ${tx.allowanceId} FOR UPDATE`;
      const allowance = await db.allowance.findUnique({ where: { id: tx.allowanceId } });
      if (!allowance || allowance.customerId !== customerId) return fail(404, 'Unknown allowance');
      if (!verifyEcdsa((allowance.payload as any).customerPubKey as EcPublicJwk, payloadStr, sig)) return fail(400, 'Invalid customer signature');

      const existing = await db.transaction.findUnique({ where: { id: tx.txId } });
      if (existing && existing.payloadHash !== payloadHash) return fail(409, 'Conflicting record for same transaction ID', { status: existing.status });
      // Rejected payments were never counted against the allowance: nothing is held, so the device may restore it.
      if (existing?.status === 'REJECTED') {
        return { httpStatus: 200, body: { txId: tx.txId, status: 'REJECTED', settlement: existing.settlement, reason: existing.reason, released: true } };
      }
      if (existing?.status === 'VOIDED') {
        return { httpStatus: 200, body: { txId: tx.txId, status: 'VOIDED', settlement: existing.settlement, reason: existing.reason, released: true } };
      }
      if (existing && existing.status !== 'SYNC_PENDING') {
        const error = existing.status === 'RECONCILED' ? 'The merchant already claimed this payment — it cannot be released' : 'This payment is under review and cannot be released';
        return fail(409, error, { status: existing.status, settlement: existing.settlement, reason: existing.reason });
      }

      const releasableAt = new Date(new Date(tx.expiry).getTime() + RELEASE_GRACE_MS);
      if (Date.now() < releasableAt.getTime()) {
        return fail(409, 'The payment QR has not expired yet — a merchant could still accept it', { releasableAt: releasableAt.toISOString() });
      }

      const log = (detail: string) => db.syncEvent.create({ data: { txId: tx.txId, source: 'CUSTOMER', result: 'RELEASED', detail } });
      if (existing) {
        await db.allowance.update({ where: { id: allowance.id }, data: { spentPaisa: { decrement: BigInt(tx.amountPaisa) } } });
        await db.transaction.update({ where: { id: tx.txId }, data: { status: 'VOIDED', settlement: 'NONE', reason: RELEASE_REASON, customerSynced: true } });
        await log('Hold released; amount returned to the allowance');
      } else {
        await db.transaction.create({
          data: {
            id: tx.txId, allowanceId: tx.allowanceId, customerId: tx.customerId, merchantId: tx.merchantId,
            amountPaisa: BigInt(tx.amountPaisa), currency: tx.currency, nonce: tx.nonce,
            txTimestamp: new Date(tx.timestamp), txExpiry: new Date(tx.expiry),
            payload: tx as unknown as Prisma.InputJsonValue, payloadHash, signature: sig,
            status: 'VOIDED', settlement: 'NONE', reason: RELEASE_REASON, customerSynced: true,
          },
        });
        await log('Unsynced payment released before any merchant receipt');
      }
      return { httpStatus: 200, body: { txId: tx.txId, status: 'VOIDED', settlement: 'NONE', reason: RELEASE_REASON, released: true } };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 },
  );
}
