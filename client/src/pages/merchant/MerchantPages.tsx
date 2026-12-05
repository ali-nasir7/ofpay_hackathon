import { useCallback, useEffect, useMemo, useState } from 'react';
import { Logout } from "../Common";
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Btn, Card, CopyBox, Empty, QR, Scanner, Shell, Spinner, Stat } from '../../components/ui';
import * as db from '../../lib/db';
import * as mer from '../../lib/merchant';
import { OfflineError, api, notify, pkr, useOnline } from '../../lib/net';
import type { MerchantRequestQR, Receipt, Session } from '../../lib/types';
import { parsePaymentQR, type Check } from '../../lib/verify';

function useMerchantData(s: Session) {
  const online = useOnline();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [issuer, setIssuer] = useState<{ kid: string; fetchedAt: string } | undefined>();
  const [settled, setSettled] = useState<number | undefined>();
  const [err, setErr] = useState('');
  const [syncMsg, setSyncMsg] = useState('');

  const refresh = useCallback(async () => {
    setErr('');
    setReceipts(await db.listReceipts());
    setIssuer(await db.getIssuerKeyCache());
    try {
      await mer.provisionIssuerKey();
      setIssuer(await db.getIssuerKeyCache());
      const r = await mer.syncMerchant(s);
      if (r.synced) setSyncMsg(`Synced ${r.synced} receipt(s) with server`);
      const p = await api('/api/merchant/profile', { token: s.token });
      setSettled(p.settledBalancePaisa);
      setReceipts(await db.listReceipts());
    } catch (e: any) {
      if (!(e instanceof OfflineError)) setErr(e.message);
    }
  }, [s]);

  useEffect(() => {
    refresh();
  }, [online, refresh]);
  return { online, receipts, issuer, settled, err, syncMsg, refresh };
}

export function MerchantDashboard({ s }: { s: Session }) {
  const { online, receipts, issuer, settled, err, syncMsg } = useMerchantData(s);
  const today = new Date().toDateString();
  const todays = receipts.filter((r) => new Date(r.verifiedAt).toDateString() === today && r.status !== 'REJECTED');
  const pendingSettle = receipts.filter((r) => r.settlement === 'PENDING').reduce((a, r) => a + r.tx.amountPaisa, 0);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  return (
    <Shell role="merchant" session={s}>
      <div className="-mx-4 -mt-4 rounded-b-3xl bg-navy-900 px-5 pb-6 pt-2 text-white">
        <div className="text-xs uppercase tracking-widest text-white/50">Today's offline receipts</div>
        <div className="tabular mt-1 text-4xl font-bold">{pkr(todays.reduce((a, r) => a + r.tx.amountPaisa, 0))}</div>
        <div className="mt-1 text-xs text-white/50">{todays.length} payment(s) today</div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-amber-400/15 p-4 ring-1 ring-amber-400/30">
            <div className="text-[11px] uppercase tracking-wide text-amber-200">Settlement pending</div>
            <div className="tabular mt-1 text-xl font-semibold text-amber-300">{pkr(pendingSettle)}</div>
          </div>
          <div className="rounded-2xl bg-white/10 p-4">
            <div className="text-[11px] uppercase tracking-wide text-white/60">Settled (simulated)</div>
            <div className="tabular mt-1 text-xl font-semibold">{settled !== undefined ? pkr(settled) : '—'}</div>
          </div>
        </div>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
      {syncMsg && <Alert kind="success">{syncMsg}</Alert>}
      {!issuer && <Alert kind="warn">Issuer key not yet provisioned — connect once before accepting offline payments.</Alert>}
      {!online && issuer && <Alert kind="info">Offline mode: payments are verified locally using the cached issuer key.</Alert>}
      <div className="grid grid-cols-2 gap-3">
        <Link to="/m/receive"><Btn variant="success">Receive payment</Btn></Link>
        <Link to="/m/scan"><Btn variant="secondary">Scan payment</Btn></Link>
      </div>
      {perm !== 'granted' && typeof Notification !== 'undefined' && (
        <Btn variant="ghost" onClick={async () => setPerm(await Notification.requestPermission())}>Enable payment notifications</Btn>
      )}
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-navy-900">Recent receipts</h2>
          <Link to="/m/history" className="text-xs font-semibold text-navy-700">View all</Link>
        </div>
        <ReceiptList receipts={receipts.slice(0, 5)} />
      </Card>
      <Card className="text-xs text-slate-500">
        Trusted issuer key: <span className="font-mono">{issuer?.kid ?? 'none'}</span>
        {issuer && <> · cached {new Date(issuer.fetchedAt).toLocaleString()}</>}
      </Card>
    </Shell>
  );
}

function ReceiptList({ receipts }: { receipts: Receipt[] }) {
  if (!receipts.length) return <Empty>No receipts yet</Empty>;
  return (
    <ul className="divide-y divide-slate-100">
      {receipts.map((r) => (
        <li key={r.txId}>
          <Link to={`/m/receipt/${r.txId}`} className="flex items-center justify-between py-3">
            <div>
              <div className="text-sm font-semibold text-navy-900">From {r.tx.customerId}</div>
              <div className="text-xs text-slate-500">{new Date(r.verifiedAt).toLocaleString()}</div>
            </div>
            <div className="text-right">
              <div className="tabular text-sm font-bold text-emerald-700">+{pkr(r.tx.amountPaisa)}</div>
              <div className="flex justify-end gap-1"><Badge s={r.status} /><Badge s={r.settlement} /></div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function MerchantReceive({ s }: { s: Session }) {
  const [amount, setAmount] = useState('');
  const [req, setReq] = useState<MerchantRequestQR | null>(null);
  const value = useMemo(() => (req ? JSON.stringify(req) : ''), [req]);
  return (
    <Shell role="merchant" session={s} title="Receive payment" back="/m">
      {!req ? (
        <Card>
          <h2 className="font-semibold text-navy-900">New payment request</h2>
          <p className="mt-1 text-xs text-slate-500">Leave amount empty to let the customer enter it.</p>
          <label className="mt-4 block text-xs font-semibold text-slate-600">Amount (PKR, optional)</label>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="Customer enters"
            className="tabular mt-1 w-full rounded-xl bg-slate-50 px-4 py-3 text-2xl font-bold text-navy-900 ring-1 ring-slate-300 focus:outline-none focus:ring-navy-700" />
          <div className="mt-4"><Btn onClick={() => setReq(mer.makeRequest(s, amount ? Math.round(Number(amount) * 100) : undefined))}>Generate QR</Btn></div>
        </Card>
      ) : (
        <>
          <Card className="text-center">
            <div className="text-xs uppercase tracking-widest text-slate-500">Scan to pay</div>
            <div className="mt-1 text-xl font-bold text-navy-900">{req.merchantName}</div>
            <div className="tabular text-3xl font-bold text-navy-900">{req.amountPaisa ? pkr(req.amountPaisa) : 'Any amount'}</div>
            <div className="mt-4"><QR value={value} size={260} /></div>
            <div className="mt-3 font-mono text-[11px] text-slate-500">{req.requestId} · expires {new Date(req.expiresAt).toLocaleTimeString()}</div>
          </Card>
          <CopyBox text={value} label="Copy request code (same-device demo)" />
          <Link to="/m/scan"><Btn variant="success">Next: scan customer's payment QR</Btn></Link>
          <Btn variant="ghost" onClick={() => setReq(null)}>New request</Btn>
        </>
      )}
    </Shell>
  );
}

export function MerchantScan({ s }: { s: Session }) {
  const nav = useNavigate();
  const [state, setState] = useState<{ ok: boolean; checks: Check[]; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handle = async (text: string) => {
    setBusy(true);
    try {
      const p = parsePaymentQR(text);
      const r = await mer.verifyAndStore(s, p);
      if (r.ok && r.receipt) {
        notify('Payment received', `${pkr(r.receipt.tx.amountPaisa)} — offline verified, settlement pending`);
        nav(`/m/receipt/${r.receipt.txId}?new=1`, { replace: true });
        return;
      }
      setState(r);
    } catch (e: any) {
      setState({ ok: false, checks: [], error: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell role="merchant" session={s} title="Scan customer payment" back="/m">
      {busy && <Spinner label="Verifying locally…" />}
      {!state && !busy && (
        <Card><Scanner hint="Scan the customer's payment QR. Verification runs entirely on this device — no internet needed." onResult={handle} /></Card>
      )}
      {state && (
        <>
          <div className="rounded-2xl bg-red-600 p-6 text-center text-white shadow-lg">
            <div className="text-4xl">✕</div>
            <div className="mt-2 text-xl font-bold tracking-wide">PAYMENT REJECTED</div>
            <div className="mt-1 text-sm text-red-100">{state.error ?? 'Local verification failed'}</div>
          </div>
          {state.checks.length > 0 && <Card><Checks checks={state.checks} /></Card>}
          <Btn onClick={() => setState(null)}>Scan again</Btn>
        </>
      )}
    </Shell>
  );
}

function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-2 text-sm">
      {checks.map((c) => (
        <li key={c.label} className="flex items-start gap-2">
          <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${c.ok ? 'bg-emerald-500' : 'bg-red-500'}`}>{c.ok ? '✓' : '✕'}</span>
          <div>
            <div className={c.ok ? 'text-slate-800' : 'font-semibold text-red-700'}>{c.label}</div>
            {c.detail && <div className="text-[11px] text-slate-500">{c.detail}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MerchantReceipt({ s }: { s: Session }) {
  const { txId } = useParams();
  const isNew = new URLSearchParams(location.search).has('new');
  const [r, setR] = useState<Receipt | null | undefined>();
  useEffect(() => {
    const load = () => db.getReceipt(txId!).then((x) => setR(x ?? null));
    load();
    const i = setInterval(load, 3000);
    return () => clearInterval(i);
  }, [txId]);
  if (r === undefined) return <Spinner />;
  if (!r) return <Shell role="merchant" session={s} back="/m"><Alert kind="error">Receipt not found.</Alert></Shell>;
  const reconciled = r.status === 'RECONCILED';
  const bad = r.status === 'REJECTED' || r.status === 'DISPUTED';
  return (
    <Shell role="merchant" session={s} title="Payment receipt" back="/m">
      <div className={`rounded-2xl p-6 text-center text-white shadow-lg ${bad ? 'bg-red-600' : 'bg-emerald-600'}`}>
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/20 text-3xl">{bad ? '!' : '✓'}</div>
        <div className="mt-3 text-sm font-bold tracking-[0.2em]">{bad ? `PAYMENT ${r.status}` : 'PAYMENT RECEIVED'}</div>
        <div className="tabular mt-1 text-5xl font-extrabold">{pkr(r.tx.amountPaisa)}</div>
        <div className="mt-4 flex flex-col items-center gap-2">
          <span className="rounded-full bg-white px-3 py-1 text-xs font-bold tracking-wider text-emerald-700">OFFLINE VERIFIED</span>
          {reconciled ? (
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold tracking-wider text-sky-800">RECONCILED · SETTLEMENT SIMULATED</span>
          ) : bad ? (
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold tracking-wider text-red-700">{r.reason}</span>
          ) : (
            <span className="rounded-full bg-amber-300 px-3 py-1 text-xs font-bold tracking-wider text-amber-900">SETTLEMENT PENDING</span>
          )}
        </div>
      </div>
      {isNew && <Alert kind="info">Verified on this device without contacting the server. It will be uploaded for reconciliation when online.</Alert>}
      <Card className="space-y-1 text-xs text-slate-600">
        {[
          ['Customer', r.tx.customerId],
          ['Transaction ID', r.txId],
          ['Allowance', r.tx.allowanceId],
          ['Request', r.tx.requestId ?? '—'],
          ['Signed at', new Date(r.tx.timestamp).toLocaleString()],
          ['Verified at', new Date(r.verifiedAt).toLocaleString()],
          ['Synced', r.syncedAt ? new Date(r.syncedAt).toLocaleString() : 'Pending upload'],
          ['Status', `${r.status} / ${r.settlement}`],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3"><span className="text-slate-400">{k}</span><span className="truncate font-mono">{v}</span></div>
        ))}
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Link to="/m/receive"><Btn>New payment</Btn></Link>
        <Link to="/m"><Btn variant="secondary">Dashboard</Btn></Link>
      </div>
    </Shell>
  );
}

export function MerchantHistory({ s }: { s: Session }) {
  const { receipts } = useMerchantData(s);
  return (
    <Shell role="merchant" session={s} title="Transaction history" back="/m">
      <Card><ReceiptList receipts={receipts} /></Card>
    </Shell>
  );
}

export function MerchantSync({ s }: { s: Session }) {
  const { online, receipts, issuer, settled, err, syncMsg, refresh } = useMerchantData(s);
  const [busy, setBusy] = useState(false);
  const pending = receipts.filter((r) => !r.syncedAt);
  return (
    <Shell role="merchant" session={s} title="Synchronization" back="/m">
      <Card>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Connectivity" value={online ? 'Online' : 'Offline'} tone={online ? 'green' : 'amber'} />
          <Stat label="Upload queue" value={String(pending.length)} tone={pending.length ? 'amber' : 'green'} />
          <Stat label="Issuer key" value={issuer ? 'Cached' : 'Missing'} tone={issuer ? 'green' : 'amber'} />
          <Stat label="Settled (sim.)" value={settled !== undefined ? pkr(settled) : '—'} />
        </div>
        <div className="mt-4"><Btn disabled={!online || busy} onClick={async () => { setBusy(true); await refresh(); setBusy(false); }}>{busy ? 'Syncing…' : 'Sync now'}</Btn></div>
        {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
        {syncMsg && <div className="mt-3"><Alert kind="success">{syncMsg}</Alert></div>}
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold text-navy-900">Records</h2>
        {!receipts.length ? <Empty>Nothing to sync</Empty> : (
          <ul className="divide-y divide-slate-100 text-xs">
            {receipts.map((r) => (
              <li key={r.txId} className="py-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-slate-500">{r.txId.slice(0, 14)}…</span>
                  <span className="tabular font-semibold">{pkr(r.tx.amountPaisa)}</span>
                  <span className="flex gap-1"><Badge s={r.syncedAt ? r.status : 'SYNC_PENDING'} /><Badge s={r.settlement} /></span>
                </div>
                {r.reason && <div className="mt-1 text-red-600">{r.reason}</div>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Logout role="merchant" />
    </Shell>
  );
}
