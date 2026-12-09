import type { EcPublicJwk } from './crypto';

export type Role = 'customer' | 'merchant';

export interface Session {
  token: string;
  role: Role;
  profile: { id: string; name: string };
}

export interface AllowancePayload {
  v: 1;
  allowanceId: string;
  customerId: string;
  amountPaisa: number;
  currency: 'PKR';
  issuedAt: string;
  expiresAt: string;
  customerPubKey: EcPublicJwk;
  issuer: string;
  kid: string;
}

export interface LocalAllowance {
  allowance: AllowancePayload;
  issuerSig: string;
  spentPaisa: number; // spent locally (offline)
}

export interface TxPayload {
  v: 1;
  txId: string;
  allowanceId: string;
  customerId: string;
  merchantId: string;
  requestId?: string;
  amountPaisa: number;
  currency: 'PKR';
  nonce: string;
  timestamp: string;
  expiry: string;
}

/**
 * Merchant QR. Two forms:
 *  - one-off request: requestId + expiresAt (+ optional fixed amount)
 *  - permanent store QR: static=true, no requestId/expiry — the customer enters the amount
 */
export interface MerchantRequestQR {
  t: 'OPR';
  v: 1;
  merchantId: string;
  merchantName: string;
  requestId?: string;
  currency: 'PKR';
  amountPaisa?: number;
  expiresAt?: string;
  static?: boolean;
}

/** Customer payment QR */
export interface PaymentQR {
  t: 'OPP';
  v: 1;
  tx: TxPayload;
  sig: string;
  al: AllowancePayload;
  alSig: string;
}

export type TxStatus = 'CREATED' | 'OFFLINE_VERIFIED' | 'SYNC_PENDING' | 'RECONCILED' | 'REJECTED' | 'DISPUTED' | 'VOIDED';

export interface LocalTx {
  txId: string;
  tx: TxPayload;
  sig: string;
  merchantName: string;
  qr?: string;
  status: TxStatus;
  settlement: string;
  reason?: string;
  createdAt: string;
  syncedAt?: string;
  /** Set when the hold was released and the amount returned to the local allowance. */
  releasedAt?: string;
}

export interface Receipt {
  txId: string;
  tx: TxPayload;
  sig: string;
  al: AllowancePayload;
  alSig: string;
  status: TxStatus;
  settlement: string;
  reason?: string;
  verifiedAt: string;
  syncedAt?: string;
  /** Results of the offline checks performed at acceptance (receipts created before TrustLens lack this). */
  checks?: { label: string; ok: boolean; detail?: string }[];
}
