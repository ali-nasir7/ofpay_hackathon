import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Logout } from '../Common';
import {
  Alert, AnimatedNumber, Badge, Btn, Card, CopyBox, Empty, KV, Mark, QR, Reveal, Scanner, SectionTitle, Shell, Skeleton, Spinner, Stat, toast,
} from '../../components/ui';
import { Icon } from '../../components/icons';
import { TrustLens } from '../../components/TrustLens';
import * as db from '../../lib/db';
import * as mer from '../../lib/merchant';
import { OfflineError, api, notify, pkr, useOnline } from '../../lib/net';
import { proofForMerchant } from '../../lib/proof';
import type { MerchantRequestQR, Receipt, Session } from '../../lib/types';
import { parsePaymentQR, type Check } from '../../lib/verify';

function useMerchantData(s: Session) {
  const online = useOnline();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [issuer, setIssuer] = useState<{ kid: string; fetchedAt: string } | undefined>();
  const [settled, setSettled] = useState<number | undefined>();
  const [err, setErr] = useState('');
  const [syncMsg, setSyncMsg] = useState('');

  const refresh = useCallback(async () => {
    setErr('');
    setReceipts(await db.listReceipts());
    setIssuer(await db.getIssuerKeyCache());
    setLoaded(true);
    try {
      await mer.provisionIssuerKey();
      setIssuer(await db.getIssuerKeyCache());
      const r = await mer.syncMerchant(s);
      if (r.synced) {
        setSyncMsg(`Synced ${r.synced} receipt(s) with server`);
        toast(`Synced ${r.synced} receipt(s)`, 'success');
      }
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
  return { online, receipts, loaded, issuer, settled, err, syncMsg, refresh };
}

/* ------------------------------------------------------------------ dashboard */

export function MerchantDashboard({ s }: { s: Session }) {
  const { online, receipts, loaded, issuer, settled, err, syncMsg } = useMerchantData(s);
  const today = new Date().toDateString();
  const todays = receipts.filter((r) => new Date(r.verifiedAt).toDateString() === today && r.status !== 'REJECTED');
  const todayTotal = todays.reduce((a, r) => a + r.tx.amountPaisa, 0);
  const pendingSettle = receipts.filter((r) => r.settlement === 'PENDING').reduce((a, r) => a + r.tx.amountPaisa, 0);
  const unsynced = receipts.filter((r) => !r.syncedAt).length;
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');

  return (
    <Shell role="merchant" session={s} title={s.profile.name}>
      <Reveal>
        <section className="glass relative overflow-hidden rounded-[1.6rem] p-6 sm:p-7">
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-volt/15 blur-3xl" aria-hidden />
          <div className="relative grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">Today&apos;s offline receipts</div>
              <div className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl"><AnimatedNumber value={todayTotal} format={pkr} /></div>
              <div className="mt-2 text-xs text-fg-dim">{todays.length} payment(s) verified today</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Link to="/m/receive"><Btn icon="qr">Receive</Btn></Link>
              <Link to="/m/scan"><Btn variant="secondary" icon="scan">Scan</Btn></Link>
            </div>
          </div>
        </section>
      </Reveal>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Settlement pending" value={<AnimatedNumber value={pendingSettle} format={pkr} />} tone="amber" hint="Offline verified, not yet reconciled" />
        <Stat label="Settled · simulated" value={settled !== undefined ? <AnimatedNumber value={settled} format={pkr} /> : '—'} tone="aqua" hint="Confirmed by backend" />
        <Stat label="Awaiting upload" value={unsynced} tone={unsynced ? 'amber' : 'green'} />
        <Stat label="Issuer key" value={issuer ? 'Cached' : 'Missing'} tone={issuer ? 'green' : 'red'} hint={issuer?.kid} />
      </div>

      {err && <Alert kind="error">{err}</Alert>}
      {syncMsg && <Alert kind="success">{syncMsg}</Alert>}
      {!issuer && loaded && <Alert kind="warn">Issuer key not yet provisioned — connect once before accepting offline payments.</Alert>}
      {!online && issuer && <Alert kind="info">Offline mode: payments are verified locally using the cached issuer key.</Alert>}

      <div className="grid gap-5 lg:grid-cols-5">
        <Reveal delay={0.06} className="lg:col-span-3">
          <Card>
            <SectionTitle action={<Link to="/m/history" className="text-xs font-medium text-fg-muted hover:text-fg">View all →</Link>}>Recent receipts</SectionTitle>
            {loaded ? <ReceiptList receipts={receipts.slice(0, 6)} /> : <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>}
          </Card>
        </Reveal>
        <Reveal delay={0.1} className="space-y-5 lg:col-span-2">
          <Card>
            <SectionTitle action={<Link to="/m/receive" className="text-xs font-medium text-fg-muted hover:text-fg">Print →</Link>}>Your store QR</SectionTitle>
            <div className="flex items-center gap-4">
              <div className="shrink-0"><QR value={JSON.stringify(mer.storeQR(s))} size={112} alt="Store QR code" /></div>
              <p className="text-xs leading-relaxed text-fg-muted">Permanent — customers scan it and enter the amount. Then scan their payment QR to verify it offline.</p>
            </div>
          </Card>
          <StateLegend />
          {perm !== 'granted' && typeof Notification !== 'undefined' && (
            <Btn variant="secondary" icon="bell" onClick={async () => setPerm(await Notification.requestPermission())}>Enable payment notifications</Btn>
          )}
        </Reveal>
      </div>
    </Shell>
  );
}

function StateLegend() {
  const rows: [string, string, string][] = [
    ['OFFLINE_VERIFIED', 'Offline verified', 'Signatures & limits checked on this device. Safe to hand over goods.'],
    ['PENDING', 'Settlement pending', 'Not yet uploaded / confirmed by the backend.'],
    ['RECONCILED', 'Reconciled', 'Backend re-verified it; simulated settlement done.'],
    ['REJECTED', 'Rejected / conflict', 'Failed verification or flagged — not settled.'],
  ];
  return (
    <Card>
      <SectionTitle>What the statuses mean</SectionTitle>
      <ul className="space-y-3">
        {rows.map(([k, , d]) => (
          <li key={k} className="flex items-start gap-3">
            <div className="w-32 shrink-0"><Badge s={k} /></div>
            <p className="text-xs leading-relaxed text-fg-muted">{d}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ReceiptList({ receipts }: { receipts: Receipt[] }) {
  if (!receipts.length) return <Empty icon="receipt">No receipts yet — generate a request QR to get paid.</Empty>;
  return (
    <ul className="-mx-2 divide-y divide-ink-700/60">
      {receipts.map((r, i) => (
        <motion.li key={r.txId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }}>
          <div className="flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-ink-800/60">
            <Link to={`/m/receipt/${r.txId}`} className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-volt/20 bg-volt/10 text-volt"><Icon name="arrowUpRight" className="h-4 w-4 rotate-90" /></span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">From {r.tx.customerId}</div>
                <div className="text-xs text-fg-dim">{new Date(r.verifiedAt).toLocaleString()}</div>
              </div>
            </Link>
            <div className="flex flex-col items-end gap-1">
              <div className="tabular text-sm font-semibold text-volt">+{pkr(r.tx.amountPaisa)}</div>
              <div className="flex flex-wrap justify-end gap-1"><Badge s={r.status} />{r.status === 'OFFLINE_VERIFIED' && <Badge s={r.settlement} />}</div>
            </div>
            <Link to={`/m/proof/${r.txId}`} title="View payment proof" aria-label="View payment proof"
              className="rounded-lg p-2 text-fg-dim transition hover:bg-ink-700 hover:text-volt"><Icon name="shieldCheck" className="h-4 w-4" /></Link>
          </div>
        </motion.li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ receive / scan */

export function MerchantReceive({ s }: { s: Session }) {
  const [tab, setTab] = useState<'store' | 'request'>('store');
  const [amount, setAmount] = useState('');
  const [req, setReq] = useState<MerchantRequestQR | null>(null);
  const store = useMemo(() => JSON.stringify(mer.storeQR(s)), [s]);
  const value = useMemo(() => (req ? JSON.stringify(req) : ''), [req]);
  return (
    <Shell role="merchant" session={s} title="Receive payment" back="/m">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="no-print relative grid grid-cols-2 rounded-xl border border-ink-700 bg-ink-900 p-1 text-sm font-medium" role="tablist" aria-label="QR type">
          {([['store', 'Store QR', 'store'], ['request', 'Request amount', 'qr']] as const).map(([k, l, i]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`relative z-10 flex items-center justify-center gap-2 rounded-lg py-2 transition ${tab === k ? 'text-ink-950' : 'text-fg-muted hover:text-fg'}`}>
              {tab === k && <motion.span layoutId="recv-tab" className="absolute inset-0 -z-10 rounded-lg bg-volt" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
              <Icon name={i} className="h-4 w-4" />{l}
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          {tab === 'store' ? (
            <motion.div key="store" className="space-y-4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <Card glass className="print-area text-center">
                <div className="flex items-center justify-center gap-2"><Mark size={22} /><span className="font-display text-sm font-semibold">OfflinePay</span></div>
                <div className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">Scan to pay</div>
                <div className="mt-1 font-display text-2xl font-semibold">{s.profile.name}</div>
                <div className="mt-6"><QR value={store} size={260} alt="Store QR code" /></div>
                <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-fg-muted"><Icon name="wifiOff" className="h-3.5 w-3.5 text-volt" />Works without internet · customer enters the amount</div>
                <div className="mt-1 font-mono text-[11px] text-fg-dim">{s.profile.id}</div>
              </Card>
              <div className="no-print grid grid-cols-2 gap-3">
                <Btn variant="secondary" icon="printer" onClick={() => window.print()}>Print store QR</Btn>
                <Link to="/m/scan"><Btn icon="scan">Scan payment</Btn></Link>
              </div>
              <div className="no-print"><CopyBox text={store} label="Copy store code" /></div>
              <Alert kind="info">
                Your store QR never changes — print it once. After the customer signs, <b>scan their payment QR</b>: that hands you the signed proof,
                which is what lets this device verify the payment with no internet. QR moves data one way per scan, so a payment can&apos;t arrive here unscanned while offline.
              </Alert>
            </motion.div>
          ) : !req ? (
            <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <Card>
                <SectionTitle>One-off payment request</SectionTitle>
                <p className="-mt-2 text-xs text-fg-muted">Fix the amount for this sale. The request expires in 10 minutes.</p>
                <label htmlFor="req-amt" className="mt-5 block text-xs font-medium text-fg-muted">Amount (PKR, optional)</label>
                <input id="req-amt" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" placeholder="Customer enters"
                  className="field tabular mt-1.5 text-3xl font-semibold" />
                <div className="mt-5"><Btn icon="qr" onClick={() => setReq(mer.makeRequest(s, amount ? Math.round(Number(amount) * 100) : undefined))}>Generate QR</Btn></div>
              </Card>
            </motion.div>
          ) : (
            <motion.div key="qr" className="space-y-4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Card glass className="text-center">
                <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">Scan to pay</div>
                <div className="mt-1 text-lg font-semibold">{req.merchantName}</div>
                <div className="tabular font-display text-3xl font-semibold tracking-tight">{req.amountPaisa ? pkr(req.amountPaisa) : 'Any amount'}</div>
                <div className="mt-6"><QR value={value} size={260} /></div>
                <div className="mt-4 font-mono text-[11px] text-fg-dim">{req.requestId} · expires {req.expiresAt ? new Date(req.expiresAt).toLocaleTimeString() : ''}</div>
              </Card>
              <CopyBox text={value} label="Copy request code" />
              <Link to="/m/scan"><Btn icon="scan">Next: scan customer&apos;s payment QR</Btn></Link>
              <Btn variant="ghost" icon="plus" onClick={() => setReq(null)}>New request</Btn>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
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
      <div className="mx-auto max-w-lg space-y-4">
        {busy && <Card><Spinner label="Verifying locally — no network needed…" /></Card>}
        {!state && !busy && (
          <Card><Scanner hint="Scan the customer's payment QR. Verification runs entirely on this device." onResult={handle} /></Card>
        )}
        {state && (
          <>
            <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              className="rounded-[1.6rem] border border-red-500/30 bg-gradient-to-b from-red-500/20 to-red-500/5 p-7 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white"><Icon name="x" className="h-7 w-7" /></span>
              <div className="mt-4 text-sm font-semibold uppercase tracking-[0.2em] text-red-200">Payment rejected</div>
              <div className="mt-1 text-sm text-red-100/80">{state.error ?? 'Local verification failed — do not hand over goods.'}</div>
            </motion.div>
            {state.checks.length > 0 && <Card><SectionTitle>Verification checks</SectionTitle><Checks checks={state.checks} /></Card>}
            <Btn icon="scan" onClick={() => setState(null)}>Scan again</Btn>
          </>
        )}
      </div>
    </Shell>
  );
}

function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-2.5 text-sm">
      {checks.map((c) => (
        <li key={c.label} className="flex items-start gap-2.5">
          <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${c.ok ? 'bg-volt text-ink-950' : 'bg-red-500 text-white'}`}>
            <Icon name={c.ok ? 'check' : 'x'} className="h-3 w-3" />
          </span>
          <div>
            <div className={c.ok ? 'text-fg' : 'font-medium text-red-200'}>{c.label}</div>
            {c.detail && <div className="text-[11px] text-fg-dim">{c.detail}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ receipt */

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
  if (r === undefined) return <Shell role="merchant" session={s} back="/m"><Spinner /></Shell>;
  if (!r) return <Shell role="merchant" session={s} back="/m"><Alert kind="error">Receipt not found.</Alert></Shell>;
  const reconciled = r.status === 'RECONCILED';
  const bad = r.status === 'REJECTED' || r.status === 'DISPUTED';
  return (
    <Shell role="merchant" session={s} title="Payment receipt" back="/m">
      <div className="mx-auto max-w-lg space-y-4">
        <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 20, stiffness: 220 }}
          className={`relative overflow-hidden rounded-[1.6rem] border p-7 text-center ${bad ? 'border-red-500/30 bg-gradient-to-b from-red-500/20 to-red-500/5' : 'border-volt/30 bg-gradient-to-b from-volt/20 via-volt/5 to-transparent'}`}>
          {!bad && <div className="pointer-events-none absolute left-1/2 top-0 h-40 w-40 -translate-x-1/2 rounded-full bg-volt/30 blur-3xl" aria-hidden />}
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15, type: 'spring', damping: 12 }}
            className={`relative mx-auto flex h-16 w-16 items-center justify-center rounded-full ${bad ? 'bg-red-500 text-white' : 'bg-volt text-ink-950 shadow-[0_0_40px_rgb(198_244_50/0.6)]'}`}>
            <Icon name={bad ? 'alert' : 'check'} className="h-8 w-8" />
          </motion.span>
          <div className={`relative mt-4 text-xs font-semibold uppercase tracking-[0.24em] ${bad ? 'text-red-200' : 'text-volt-soft'}`}>{bad ? `Payment ${r.status === 'DISPUTED' ? 'in conflict' : 'rejected'}` : 'Payment received'}</div>
          <div className="tabular relative mt-1 text-5xl font-semibold tracking-tight">{pkr(r.tx.amountPaisa)}</div>
          <div className="relative mt-5 flex flex-wrap justify-center gap-2">
            <Badge s="OFFLINE_VERIFIED" />
            {reconciled ? <><Badge s="RECONCILED" /><Badge s="SETTLED_SIMULATED" /></> : bad ? <Badge s={r.status} /> : <Badge s="PENDING" />}
          </div>
          {bad && r.reason && <div className="relative mt-3 text-sm text-red-100/80">{r.reason}</div>}
        </motion.div>
        {isNew && <Alert kind="info">Verified on this device without contacting the server. It uploads for reconciliation when online.</Alert>}
        <Link to={`/m/proof/${r.txId}`}><Btn icon="shieldCheck">View payment proof</Btn></Link>
        <Card>
          <div className="divide-y divide-ink-700/70">
            <KV k="Customer" v={r.tx.customerId} />
            <KV k="Transaction" v={r.txId} />
            <KV k="Allowance" v={r.tx.allowanceId} />
            <KV k="Request" v={r.tx.requestId ?? '—'} />
            <KV k="Signed at" v={new Date(r.tx.timestamp).toLocaleString()} />
            <KV k="Verified at" v={new Date(r.verifiedAt).toLocaleString()} />
            <KV k="Synced" v={r.syncedAt ? new Date(r.syncedAt).toLocaleString() : 'Pending upload'} mono={false} />
          </div>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <Link to="/m/receive"><Btn icon="plus">New payment</Btn></Link>
          <Link to="/m"><Btn variant="secondary">Dashboard</Btn></Link>
        </div>
      </div>
    </Shell>
  );
}

/* ------------------------------------------------------------------ history / sync / proof */

export function MerchantHistory({ s }: { s: Session }) {
  const { receipts, loaded } = useMerchantData(s);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'RECONCILED' | 'ISSUES'>('ALL');
  const shown = receipts.filter((r) =>
    filter === 'ALL' ? true : filter === 'PENDING' ? r.settlement === 'PENDING' : filter === 'RECONCILED' ? r.status === 'RECONCILED' : r.status === 'REJECTED' || r.status === 'DISPUTED');
  return (
    <Shell role="merchant" session={s} title="Transaction history" back="/m">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Receipts" value={receipts.length} />
        <Stat label="Total received" value={pkr(receipts.filter((r) => r.status !== 'REJECTED').reduce((a, r) => a + r.tx.amountPaisa, 0))} tone="green" />
        <Stat label="Pending" value={receipts.filter((r) => r.settlement === 'PENDING').length} tone="amber" />
        <Stat label="Reconciled" value={receipts.filter((r) => r.status === 'RECONCILED').length} tone="aqua" />
      </div>
      <Card>
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter receipts">
          {(['ALL', 'PENDING', 'RECONCILED', 'ISSUES'] as const).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${filter === f ? 'border-volt/40 bg-volt/10 text-volt' : 'border-ink-600 bg-ink-800 text-fg-muted hover:text-fg'}`}>
              {f === 'ALL' ? 'All' : f === 'PENDING' ? 'Settlement pending' : f === 'RECONCILED' ? 'Reconciled' : 'Rejected / conflict'}
            </button>
          ))}
        </div>
        {loaded ? <ReceiptList receipts={shown} /> : <Spinner />}
      </Card>
    </Shell>
  );
}

export function MerchantSync({ s }: { s: Session }) {
  const { online, receipts, issuer, settled, err, syncMsg, refresh } = useMerchantData(s);
  const [busy, setBusy] = useState(false);
  const pending = receipts.filter((r) => !r.syncedAt);
  return (
    <Shell role="merchant" session={s} title="Sync center" back="/m">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Connectivity" value={online ? 'Online' : 'Offline'} tone={online ? 'green' : 'amber'} />
        <Stat label="Upload queue" value={pending.length} tone={pending.length ? 'amber' : 'green'} />
        <Stat label="Issuer key" value={issuer ? 'Cached' : 'Missing'} tone={issuer ? 'green' : 'red'} />
        <Stat label="Settled · simulated" value={settled !== undefined ? pkr(settled) : '—'} tone="aqua" />
      </div>
      <Card>
        <Btn disabled={!online || busy} icon="sync" onClick={async () => { setBusy(true); await refresh(); setBusy(false); }}>{busy ? 'Syncing…' : online ? 'Sync now' : 'Offline — sync paused'}</Btn>
        {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
        {syncMsg && <div className="mt-3"><Alert kind="success">{syncMsg}</Alert></div>}
      </Card>
      <Card>
        <SectionTitle>Records</SectionTitle>
        {!receipts.length ? <Empty icon="sync">Nothing to sync</Empty> : (
          <ul className="divide-y divide-ink-700/60 text-xs">
            {receipts.map((r) => (
              <li key={r.txId} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/m/proof/${r.txId}`} className="font-mono text-fg-muted hover:text-volt">{r.txId.slice(0, 16)}…</Link>
                  <span className="tabular font-semibold">{pkr(r.tx.amountPaisa)}</span>
                  <span className="flex gap-1"><Badge s={r.syncedAt ? r.status : 'SYNC_PENDING'} /><Badge s={r.settlement} /></span>
                </div>
                {r.reason && <div className="mt-1 text-red-300">{r.reason}</div>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="max-w-xs"><Logout role="merchant" /></div>
    </Shell>
  );
}

export function MerchantProof({ s }: { s: Session }) {
  const { txId } = useParams();
  const load = useCallback(async () => {
    const r = await db.getReceipt(txId!);
    return r ? proofForMerchant(s, r) : null;
  }, [s, txId]);
  return (
    <Shell role="merchant" session={s} title="Payment proof" back="/m/history">
      <TrustLens load={load} />
    </Shell>
  );
}
