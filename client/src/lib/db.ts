import { openDB, type IDBPDatabase } from 'idb';
import type { LocalAllowance, LocalTx, Receipt, Role, Session } from './types';

let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB('offlinepay', 1, {
      upgrade(d) {
        d.createObjectStore('kv');
        d.createObjectStore('txs', { keyPath: 'txId' });
        d.createObjectStore('receipts', { keyPath: 'txId' });
      },
    });
  }
  return dbp;
}

export const kvGet = async <T>(key: string) => (await db()).get('kv', key) as Promise<T | undefined>;
export const kvSet = async (key: string, value: unknown) => (await db()).put('kv', value, key);
export const kvDel = async (key: string) => (await db()).delete('kv', key);

export const getSession = (role: Role) => kvGet<Session>(`session:${role}`);
export const setSession = (s: Session) => kvSet(`session:${s.role}`, s);
export const clearSession = (role: Role) => kvDel(`session:${role}`);

// Clock offset (server time - device time), learned while online
export const getClockOffset = async () => (await kvGet<number>('clockOffset')) ?? 0;
export const setClockOffset = (ms: number) => kvSet('clockOffset', ms);

// Customer
export const getDeviceKey = () => kvGet<CryptoKeyPair>('deviceKey');
export const setDeviceKey = (k: CryptoKeyPair) => kvSet('deviceKey', k);
export const getAllowances = async () => (await kvGet<LocalAllowance[]>('allowances')) ?? [];
export const setAllowances = (a: LocalAllowance[]) => kvSet('allowances', a);
export const putTx = async (t: LocalTx) => (await db()).put('txs', t);
export const listTxs = async () =>
  ((await (await db()).getAll('txs')) as LocalTx[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

// Merchant
export const getIssuerKeyCache = () => kvGet<{ kid: string; jwk: any; fetchedAt: string }>('issuerKey');
export const setIssuerKeyCache = (k: unknown) => kvSet('issuerKey', k);
export const getReceipt = async (id: string) => (await db()).get('receipts', id) as Promise<Receipt | undefined>;
export const putReceipt = async (r: Receipt) => (await db()).put('receipts', r);
export const listReceipts = async () =>
  ((await (await db()).getAll('receipts')) as Receipt[]).sort((a, b) => b.verifiedAt.localeCompare(a.verifiedAt));

export async function wipeRole(role: Role) {
  const d = await db();
  if (role === 'customer') {
    await d.clear('txs');
    await d.delete('kv', 'allowances');
    await d.delete('kv', 'wallet');
  } else {
    await d.clear('receipts');
  }
}
