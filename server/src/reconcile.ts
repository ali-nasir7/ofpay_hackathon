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
  status: 'RECONCILED' | 'REJECTED' | 'DISPUTED';
  settlement: string;
  duplicate: boolean;
  reason?: string;
}

// Device clocks drift; spending is bounded by the allowance amount, so time checks are lenient.
const CLOCK_SKEW_MS = 30 * 60 * 1000;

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

      // 6. Simulated settlement: move reserved funds to merchant
      await db.allowance.update({ where: { id: allowance.id }, data: { spentPaisa: { increment: amount } } });
      await db.customer.update({ where: { id: allowance.customerId }, data: { reservedPaisa: { decrement: amount } } });
      await db.merchant.update({ where: { id: merchant.id }, data: { settledBalancePaisa: { increment: amount } } });
      return store('RECONCILED', 'SETTLED_SIMULATED');
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15000 },
  );
}
