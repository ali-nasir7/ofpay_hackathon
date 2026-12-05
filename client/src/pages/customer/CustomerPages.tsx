import { useCallback, useEffect, useState } from 'react';
import { Logout } from "../Common";
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Btn, Card, CopyBox, Empty, QR, Scanner, Shell, Spinner, Stat } from '../../components/ui';
import * as cust from '../../lib/customer';
import * as db from '../../lib/db';
import { OfflineError, pkr, useOnline } from '../../lib/net';
import type { LocalAllowance, LocalTx, MerchantRequestQR, Session } from '../../lib/types';

function useCustomerData(s: Session) {
  const online = useOnline();
  const [wallet, setWallet] = useState<cust.WalletInfo | undefined>();
  const [off, setOff] = useState<{ allowances: LocalAllowance[]; totalPaisa: number; remainingPaisa: number }>();
  const [txs, setTxs] = useState<LocalTx[]>([]);
  const [err, setErr] = useState('');
  const [syncMsg, setSyncMsg] = useState('');

  const load = useCallback(async () => {
    setWallet(await cust.cachedWallet());
    setOff(await cust.offlineSummary());
    setTxs(await db.listTxs());
  }, []);

  const refresh = useCallback(async () => {
    setErr('');
    await load();
    try {
      const r = await cust.syncCustomer(s);
      if (r.synced) setSyncMsg(`Synced ${r.synced} transaction(s) with server`);
      setWallet(await cust.fetchWallet(s));
      setTxs(await db.listTxs());
    } catch (e: any) {
      if (!(e instanceof OfflineError)) setErr(e.message);
    }
  }, [s, load]);

  useEffect(() => {
    refresh();
  }, [online, refresh]);

  return { online, wallet, off, txs, err, syncMsg, refresh, load };
}

export function CustomerDashboard({ s }: { s: Session }) {
  const { online, wallet, off, txs, err, syncMsg } = useCustomerData(s);
  const pending = txs.filter((t) => !t.syncedAt).length;
  return (
    <Shell role="customer" session={s} title={`Hi, ${s.profile.name}`}>
      <div className="-mt-4 rounded-b-3xl bg-navy-900 px-5 pb-6 pt-2 text-white -mx-4">
        <div className="text-xs uppercase tracking-widest text-white/50">Wallet balance</div>
        <div className="tabular mt-1 text-4xl font-bold">{wallet ? pkr(wallet.balancePaisa) : '—'}</div>
        {wallet && <div className="mt-1 text-xs text-white/50">Reserved for offline: {pkr(wallet.reservedPaisa)} · updated {new Date(wallet.fetchedAt).toLocaleTimeString()}</div>}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/10 p-4">
            <div className="text-[11px] uppercase tracking-wide text-white/60">Offline allowance</div>
            <div className="tabular mt-1 text-xl font-semibold">{off ? pkr(off.totalPaisa) : '—'}</div>
          </div>
          <div className="rounded-2xl bg-emerald-400/15 p-4 ring-1 ring-emerald-400/30">
            <div className="text-[11px] uppercase tracking-wide text-emerald-200">Remaining</div>
            <div className="tabular mt-1 text-xl font-semibold text-emerald-300">{off ? pkr(off.remainingPaisa) : '—'}</div>
          </div>
        </div>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {syncMsg && <Alert kind="success">{syncMsg}</Alert>}
      {!online && <Alert kind="warn">You're offline. You can still pay up to your remaining offline allowance.</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Link to="/c/scan"><Btn variant="success">Scan &amp; Pay</Btn></Link>
        <Link to="/c/allowance"><Btn variant="secondary">Reserve allowance</Btn></Link>
      </div>
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-navy-900">Recent transactions</h2>
          <Link to="/c/history" className="text-xs font-semibold text-navy-700">View all</Link>
        </div>
        <TxList txs={txs.slice(0, 4)} />
      </Card>
      <Card className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-navy-900">Sync status</div>
          <div className="text-xs text-slate-500">{pending ? `${pending} transaction(s) waiting to upload` : 'Everything synced'}</div>
        </div>
        <Link to="/c/sync" className="text-xs font-semibold text-navy-700">Details →</Link>
      </Card>
    </Shell>
  );
}

function TxList({ txs }: { txs: LocalTx[] }) {
  if (!txs.length) return <Empty>No transactions yet</Empty>;
  return (
    <ul className="divide-y divide-slate-100">
      {txs.map((t) => (
        <li key={t.txId}>
          <Link to={`/c/pay/${t.txId}`} className="flex items-center justify-between py-3">
            <div>
              <div className="text-sm font-semibold text-navy-900">{t.merchantName}</div>
              <div className="text-xs text-slate-500">{new Date(t.createdAt).toLocaleString()}</div>
            </div>
            <div className="text-right">
              <div className="tabular text-sm font-bold text-navy-900">−{pkr(t.tx.amountPaisa)}</div>
              <Badge s={t.syncedAt ? t.status : 'SYNC_PENDING'} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AllowancePage({ s }: { s: Session }) {
  const { online, wallet, off, refresh } = useCustomerData(s);
  const [amount, setAmount] = useState('2000');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ k: 'error' | 'success'; t: string } | null>(null);

  const reserve = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const paisa = Math.round(Number(amount) * 100);
      if (!(paisa > 0)) throw new Error('Enter a valid amount');
      await cust.reserveAllowance(s, paisa);
      setMsg({ k: 'success', t: `Reserved ${pkr(paisa)} — signed by issuer and stored on this device.` });
      await refresh();
    } catch (e: any) {
      setMsg({ k: 'error', t: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell role="customer" session={s} title="Offline allowance" back="/c">
      <Card>
        <h2 className="font-semibold text-navy-900">Reserve offline spending</h2>
        <p className="mt-1 text-xs text-slate-500">Funds are locked in your wallet and a signed allowance is issued to this device. Requires internet.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat label="Wallet available" value={wallet ? pkr(wallet.balancePaisa) : '—'} />
          <Stat label="Offline remaining" value={off ? pkr(off.remainingPaisa) : '—'} tone="green" />
        </div>
        <label className="mt-4 block text-xs font-semibold text-slate-600">Amount (PKR)</label>
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal"
          className="tabular mt-1 w-full rounded-xl bg-slate-50 px-4 py-3 text-2xl font-bold text-navy-900 ring-1 ring-slate-300 focus:outline-none focus:ring-navy-700" />
        <div className="mt-2 flex gap-2">
          {[1000, 2000, 5000].map((v) => (
            <button key={v} onClick={() => setAmount(String(v))} className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">PKR {v.toLocaleString()}</button>
          ))}
        </div>
        <div className="mt-4">
          <Btn onClick={reserve} disabled={busy || !online}>{busy ? 'Reserving…' : online ? 'Reserve allowance' : 'Go online to reserve'}</Btn>
        </div>
        {msg && <div className="mt-3"><Alert kind={msg.k}>{msg.t}</Alert></div>}
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold text-navy-900">Allowance details</h2>
        {!off?.allowances.length ? (
          <Empty>No active allowance on this device</Empty>
        ) : (
          <ul className="space-y-3">
            {off.allowances.map((a) => (
              <li key={a.allowance.allowanceId} className="rounded-xl bg-slate-50 p-3 text-xs ring-1 ring-slate-200">
                <div className="flex justify-between">
                  <span className="font-mono text-slate-500">{a.allowance.allowanceId.slice(0, 15)}…</span>
                  <Badge s="OFFLINE_VERIFIED" />
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div><div className="text-slate-500">Issued</div><div className="tabular font-bold">{pkr(a.allowance.amountPaisa)}</div></div>
                  <div><div className="text-slate-500">Spent</div><div className="tabular font-bold">{pkr(a.spentPaisa)}</div></div>
                  <div><div className="text-slate-500">Remaining</div><div className="tabular font-bold text-emerald-600">{pkr(cust.remaining(a))}</div></div>
                </div>
                <div className="mt-2 text-slate-500">Expires {new Date(a.allowance.expiresAt).toLocaleString()} · issuer key {a.allowance.kid}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Shell>
  );
}

export function CustomerScan({ s }: { s: Session }) {
  const nav = useNavigate();
  const [err, setErr] = useState('');
  return (
    <Shell role="customer" session={s} title="Scan merchant QR" back="/c">
      <Card>
        <Scanner hint="Point the camera at the merchant's payment-request QR." onResult={(t) => {
          try {
            const req = cust.parseMerchantQR(t);
            nav('/c/confirm', { state: req });
          } catch (e: any) {
            setErr(e.message);
          }
        }} />
        {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
      </Card>
    </Shell>
  );
}

export function CustomerConfirm({ s }: { s: Session }) {
  const nav = useNavigate();
  const req = useLocation().state as MerchantRequestQR | null;
  const [amount, setAmount] = useState(req?.amountPaisa ? String(req.amountPaisa / 100) : '1000');
  const [off, setOff] = useState<{ remainingPaisa: number }>();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { cust.offlineSummary().then(setOff); }, []);
  if (!req) return <Shell role="customer" session={s} back="/c"><Alert kind="error">No merchant selected. <Link className="underline" to="/c/scan">Scan again</Link></Alert></Shell>;

  const paisa = Math.round(Number(amount) * 100);
  const over = off ? paisa > off.remainingPaisa : false;
  const pay = async () => {
    setBusy(true);
    setErr('');
    try {
      const qr = await cust.createPayment(req, paisa, s.profile.id);
      nav(`/c/pay/${qr.tx.txId}`, { replace: true });
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Shell role="customer" session={s} title="Confirm payment" back="/c/scan">
      <Card>
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy-900 text-lg font-bold text-white">{req.merchantName[0]}</div>
          <div>
            <div className="font-semibold text-navy-900">{req.merchantName}</div>
            <div className="font-mono text-[11px] text-slate-500">{req.merchantId} · {req.requestId}</div>
          </div>
        </div>
        <label className="mt-5 block text-xs font-semibold text-slate-600">Amount (PKR)</label>
        <input value={amount} disabled={!!req.amountPaisa} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" autoFocus
          className="tabular mt-1 w-full rounded-xl bg-slate-50 px-4 py-3 text-3xl font-bold text-navy-900 ring-1 ring-slate-300 focus:outline-none focus:ring-navy-700 disabled:opacity-70" />
        <div className="mt-2 text-xs text-slate-500">Offline allowance remaining: <b className="text-emerald-600">{off ? pkr(off.remainingPaisa) : '—'}</b></div>
        {over && <div className="mt-3"><Alert kind="error">Amount exceeds your remaining offline allowance.</Alert></div>}
        {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
        <div className="mt-4">
          <Btn variant="success" onClick={pay} disabled={busy || over || !(paisa > 0)}>{busy ? 'Signing…' : `Sign & pay ${paisa > 0 ? pkr(paisa) : ''}`}</Btn>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-400">Signed on-device with ECDSA P-256. Your private key never leaves this device.</p>
      </Card>
    </Shell>
  );
}

export function PaymentStatus({ s }: { s: Session }) {
  const { txId } = useParams();
  const [t, setT] = useState<LocalTx | null | undefined>();
  useEffect(() => {
    const load = () => db.listTxs().then((l) => setT(l.find((x) => x.txId === txId) ?? null));
    load();
    const i = setInterval(load, 3000);
    return () => clearInterval(i);
  }, [txId]);
  if (t === undefined) return <Spinner />;
  if (!t) return <Shell role="customer" session={s} back="/c"><Alert kind="error">Transaction not found.</Alert></Shell>;
  return (
    <Shell role="customer" session={s} title="Payment" back="/c">
      <Card className="text-center">
        <div className="text-xs uppercase tracking-widest text-slate-500">Pay {t.merchantName}</div>
        <div className="tabular mt-1 text-4xl font-bold text-navy-900">{pkr(t.tx.amountPaisa)}</div>
        <div className="mt-2"><Badge s={t.syncedAt ? t.status : 'SYNC_PENDING'} /> {t.syncedAt && <Badge s={t.settlement} />}</div>
        {!t.syncedAt && <p className="mt-4 text-sm text-slate-600">Show this QR to the merchant to scan.</p>}
        <div className="mt-4">{t.qr && <QR value={t.qr} size={300} />}</div>
        {t.reason && <div className="mt-3"><Alert kind="error">{t.reason}</Alert></div>}
      </Card>
      {t.qr && <CopyBox text={t.qr} label="Copy payment code (for same-device demo)" />}
      <Card className="space-y-1 text-xs text-slate-600">
        <Row k="Transaction ID" v={t.txId} />
        <Row k="Allowance" v={t.tx.allowanceId} />
        <Row k="Created" v={new Date(t.createdAt).toLocaleString()} />
        <Row k="Expires" v={new Date(t.tx.expiry).toLocaleString()} />
        <Row k="Synced" v={t.syncedAt ? new Date(t.syncedAt).toLocaleString() : 'Not yet — will upload when online'} />
      </Card>
      <Link to="/c"><Btn variant="secondary">Done</Btn></Link>
    </Shell>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3"><span className="text-slate-400">{k}</span><span className="truncate font-mono">{v}</span></div>
);

export function CustomerHistory({ s }: { s: Session }) {
  const { txs } = useCustomerData(s);
  return (
    <Shell role="customer" session={s} title="Transaction history" back="/c">
      <Card><TxList txs={txs} /></Card>
    </Shell>
  );
}

export function CustomerSync({ s }: { s: Session }) {
  const { online, txs, wallet, err, syncMsg, refresh } = useCustomerData(s);
  const [busy, setBusy] = useState(false);
  const pending = txs.filter((t) => !t.syncedAt);
  return (
    <Shell role="customer" session={s} title="Synchronization" back="/c">
      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Connectivity" value={online ? 'Online' : 'Offline'} tone={online ? 'green' : 'amber'} />
          <Stat label="Upload queue" value={String(pending.length)} tone={pending.length ? 'amber' : 'green'} />
        </div>
        <div className="mt-3 text-xs text-slate-500">Last server refresh: {wallet ? new Date(wallet.fetchedAt).toLocaleString() : 'never'}</div>
        <div className="mt-4"><Btn disabled={!online || busy} onClick={async () => { setBusy(true); await refresh(); setBusy(false); }}>{busy ? 'Syncing…' : 'Sync now'}</Btn></div>
        {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
        {syncMsg && <div className="mt-3"><Alert kind="success">{syncMsg}</Alert></div>}
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold text-navy-900">Records</h2>
        {!txs.length ? <Empty>Nothing to sync</Empty> : (
          <ul className="divide-y divide-slate-100 text-xs">
            {txs.map((t) => (
              <li key={t.txId} className="flex items-center justify-between py-2">
                <span className="font-mono text-slate-500">{t.txId.slice(0, 14)}…</span>
                <span className="tabular font-semibold">{pkr(t.tx.amountPaisa)}</span>
                <span className="flex gap-1"><Badge s={t.syncedAt ? t.status : 'SYNC_PENDING'} />{t.syncedAt && <Badge s={t.settlement} />}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Logout role="customer" />
    </Shell>
  );
}
