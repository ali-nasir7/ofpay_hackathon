import { verifyCanonical, type EcPublicJwk } from './crypto';
import type { PaymentQR } from './types';

export interface VerifyContext {
  merchantId: string;
  issuerJwk: EcPublicJwk;
  issuerKid: string;
  /** Has this txId already been accepted locally? */
  isDuplicate: (txId: string) => Promise<boolean>;
  /** Sum (paisa) already accepted locally against this allowance */
  spentOnAllowance: (allowanceId: string) => Promise<number>;
  now?: number;
}

export interface Check {
  label: string;
  ok: boolean;
  detail?: string;
}

export function parsePaymentQR(text: string): PaymentQR {
  let obj: any;
  try {
    obj = JSON.parse(text.trim());
  } catch {
    throw new Error('Not a valid OfflinePay payment code');
  }
  if (obj?.t !== 'OPP' || obj.v !== 1 || !obj.tx || !obj.sig || !obj.al || !obj.alSig) {
    throw new Error(obj?.t === 'OPR' ? 'This is a merchant request QR, not a customer payment' : 'Not an OfflinePay payment QR');
  }
  return obj as PaymentQR;
}

/** Fully local verification — no network access. */
export async function verifyPaymentOffline(p: PaymentQR, ctx: VerifyContext): Promise<{ ok: boolean; checks: Check[] }> {
  const now = ctx.now ?? Date.now();
  const { tx, al } = p;
  const checks: Check[] = [];
  const add = (label: string, ok: boolean, detail?: string) => checks.push({ label, ok, detail });

  add('Issuer key trusted', al.kid === ctx.issuerKid, al.kid === ctx.issuerKid ? al.kid : `unknown issuer key ${al.kid}`);
  add('Issuer signature on allowance', await verifyCanonical(ctx.issuerJwk, al, p.alSig));
  add('Customer signature on transaction', await verifyCanonical(al.customerPubKey, tx, p.sig));
  add('Customer key bound to allowance', tx.customerId === al.customerId, `customer ${tx.customerId}`);
  add('Allowance ID matches', tx.allowanceId === al.allowanceId);
  add('Addressed to this merchant', tx.merchantId === ctx.merchantId, tx.merchantId);
  add('Currency PKR', tx.currency === 'PKR' && al.currency === 'PKR');
  add('Amount valid', Number.isInteger(tx.amountPaisa) && tx.amountPaisa > 0);
  add('Transaction not expired', new Date(tx.expiry).getTime() > now, `expires ${new Date(tx.expiry).toLocaleTimeString()}`);
  add('Allowance not expired', new Date(al.expiresAt).getTime() > now, `valid until ${new Date(al.expiresAt).toLocaleString()}`);
  const spent = await ctx.spentOnAllowance(al.allowanceId);
  add(
    'Within allowance limit',
    spent + tx.amountPaisa <= al.amountPaisa,
    `${(spent + tx.amountPaisa) / 100} of ${al.amountPaisa / 100} PKR used at this merchant`,
  );
  add('Not a duplicate (local)', !(await ctx.isDuplicate(tx.txId)), tx.txId.slice(0, 13) + '…');

  return { ok: checks.every((c) => c.ok), checks };
}
