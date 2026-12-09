import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Logout } from '../Common';
import {
  Alert, AnimatedNumber, Badge, Btn, Card, CopyBox, Empty, KV, ProgressBar, QR, Reveal, Scanner, SectionTitle, Shell, Skeleton, Spinner, Stat, toast,
} from '../../components/ui';
import { Icon } from '../../components/icons';
import { TrustLens } from '../../components/TrustLens';
import { PinSheet } from '../../components/PinPad';
import * as cust from '../../lib/customer';
import * as db from '../../lib/db';
import { OfflineError, pkr, useOnline } from '../../lib/net';
import { proofForCustomer } from '../../lib/proof';
import type { LocalAllowance, LocalTx, MerchantRequestQR, Session } from '../../lib/types';

function useCustomerData(s: Session) {
  const online = useOnline();
  const [wallet, setWallet] = useState<cust.WalletInfo | undefined>();
  const [off, setOff] = useState<{ allowances: LocalAllowance[]; totalPaisa: number; remainingPaisa: number }>();
  const [txs, setTxs] = useState<LocalTx[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState('');
  const [syncMsg, setSyncMsg] = useState('');

  const load = useCallback(async () => {
    setWallet(await cust.cachedWallet());
    setOff(await cust.offlineSummary());
    setTxs(await db.listTxs());
    setLoaded(true);
  }, []);

  const refresh = useCallback(async () => {
    setErr('');
    await load();
    try {
      const r = await cust.syncCustomer(s);
      if (r.synced) {
        setSyncMsg(`Synced ${r.synced} transaction(s) with server`);
        toast(`Synced ${r.synced} transaction(s)`, 'success');
      }
      setWallet(await cust.fetchWallet(s));
      setTxs(await db.listTxs());
    } catch (e: any) {
      if (!(e instanceof OfflineError)) setErr(e.message);
    }
  }, [s, load]);

  useEffect(() => {
    refresh();
  }, [online, refresh]);

  return { online, wallet, off, txs, loaded, err, syncMsg, refresh, load };
}

/* ------------------------------------------------------------------ dashboard */

export function CustomerDashboard({ s }: { s: Session }) {
  const { online, wallet, off, txs, loaded, err, syncMsg } = useCustomerData(s);
  const pending = txs.filter((t) => !t.syncedAt).length;
  const used = off ? off.totalPaisa - off.remainingPaisa : 0;

  return (
    <Shell role="customer" session={s} title={`Good to see you, ${s.profile.name}`}>
      <div className="grid gap-5 lg:grid-cols-5">
        {/* Balance hero */}
        <Reveal className="lg:col-span-3">
          <section className="glass relative overflow-hidden rounded-[1.6rem] p-6 sm:p-7">
            <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-volt/15 blur-3xl" aria-hidden />
            <div className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full bg-aqua/10 blur-3xl" aria-hidden />
            <div className="relative">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">Available balance</span>
                <span className="font-mono text-[11px] text-fg-dim">PKR</span>
              </div>
              <div className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
                {wallet ? <AnimatedNumber value={wallet.balancePaisa} format={pkr} /> : loaded ? <span className="text-fg-dim">—</span> : <Skeleton className="h-12 w-56" />}
              </div>
              <div className="mt-2 text-xs text-fg-dim">
                {wallet ? <>Reserved for offline {pkr(wallet.reservedPaisa)} · updated {new Date(wallet.fetchedAt).toLocaleTimeString()}</> : 'Connect once to load your balance'}
              </div>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <Link to="/c/scan"><Btn icon="scan">Scan &amp; pay</Btn></Link>
                <Link to="/c/allowance"><Btn variant="secondary" icon="shield">Reserve</Btn></Link>
              </div>
            </div>
          </section>
        </Reveal>

        {/* Allowance ring */}
        <Reveal delay={0.06} className="lg:col-span-2">
          <Card className="h-full">
            <SectionTitle action={<Link to="/c/allowance" className="text-xs font-medium text-fg-muted hover:text-fg">Details →</Link>}>Offline allowance</SectionTitle>
            <div className="flex items-center gap-5">
              <Ring value={off?.remainingPaisa ?? 0} max={off?.totalPaisa ?? 0} />
              <div className="min-w-0 space-y-3">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.12em] text-fg-dim">Remaining</div>
                  <div className="text-2xl font-semibold text-volt">{off ? <AnimatedNumber value={off.remainingPaisa} format={pkr} /> : '—'}</div>
                </div>
                <div className="text-xs text-fg-muted">
                  {off?.totalPaisa ? <>{pkr(used)} spent of {pkr(off.totalPaisa)}</> : 'No active allowance on this device'}
                </div>
              </div>
            </div>
          </Card>
        </Reveal>
      </div>

      <Reveal delay={0.04}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total funds" value={wallet ? pkr(wallet.balancePaisa + wallet.reservedPaisa) : '—'} hint="Available + reserved" />
          <Stat label="Reserved for offline" value={wallet ? pkr(wallet.reservedPaisa) : '—'} tone="aqua" hint="Locked by the issuer" />
          <Stat label="Offline limit left" value={off ? pkr(off.remainingPaisa) : '—'} tone="green" hint="Payable with no internet" />
          <Stat label="Pending sync" value={pending} tone={pending ? 'amber' : 'green'} hint={pending ? 'Uploads when online' : 'All uploaded'} />
        </div>
      </Reveal>

      {err && <Alert kind="error">{err}</Alert>}
      {syncMsg && <Alert kind="success">{syncMsg}</Alert>}
      {!online && <Alert kind="warn">You&apos;re offline. You can still pay up to your remaining offline allowance — it syncs later.</Alert>}

      <div className="grid gap-5 lg:grid-cols-5">
        <Reveal delay={0.1} className="lg:col-span-3">
          <Card>
            <SectionTitle action={<Link to="/c/history" className="text-xs font-medium text-fg-muted hover:text-fg">View all →</Link>}>Recent transactions</SectionTitle>
            {loaded ? <TxList txs={txs.slice(0, 5)} /> : <ListSkeleton />}
          </Card>
        </Reveal>
        <Reveal delay={0.14} className="lg:col-span-2">
          <Card>
            <SectionTitle>Sync status</SectionTitle>
            <div className="flex items-center gap-3">
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${pending ? 'bg-amber-400/10 text-amber-300' : 'bg-volt/10 text-volt'}`}>
                <Icon name={pending ? 'clock' : 'checkCircle'} />
              </span>
              <div>
                <div className="text-sm font-medium">{pending ? `${pending} waiting to upload` : 'Everything synced'}</div>
                <div className="text-xs text-fg-dim">{online ? 'Uploads automatically while online' : 'Will upload when you reconnect'}</div>
              </div>
            </div>
            <Link to="/c/sync" className="mt-4 block"><Btn variant="secondary" size="sm" icon="sync">Open sync center</Btn></Link>
          </Card>
        </Reveal>
      </div>
    </Shell>
  );
}

function Ring({ value, max }: { value: number; max: number }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? value / max : 0;
  return (
    <svg width="96" height="96" viewBox="0 0 96 96" className="shrink-0" role="img" aria-label={`${Math.round(pct * 100)}% of allowance remaining`}>
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--color-ink-700)" strokeWidth="9" />
      <motion.circle cx="48" cy="48" r={r} fill="none" stroke="url(#ringGrad)" strokeWidth="9" strokeLinecap="round"
        strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        transform="rotate(-90 48 48)" />
      <defs>
        <linearGradient id="ringGrad" x1="0" x2="1" y1="0" y2="1"><stop offset="0%" stopColor="#c6f432" /><stop offset="100%" stopColor="#38d6f0" /></linearGradient>
      </defs>
      <text x="48" y="53" textAnchor="middle" className="fill-fg text-[15px] font-semibold">{Math.round(pct * 100)}%</text>
    </svg>
  );
}

function ListSkeleton() {
  return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>;
}

function TxList({ txs }: { txs: LocalTx[] }) {
  if (!txs.length) return <Empty icon="receipt">No transactions yet — scan a merchant QR to pay.</Empty>;
  return (
    <ul className="-mx-2 divide-y divide-ink-700/60">
      {txs.map((t, i) => (
        <motion.li key={t.txId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }}>
          <div className="flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-ink-800/60">
            <Link to={`/c/pay/${t.txId}`} className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ink-600 bg-ink-800 text-sm font-semibold">{t.merchantName[0]}</span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{t.merchantName}</div>
                <div className="text-xs text-fg-dim">{new Date(t.createdAt).toLocaleString()}</div>
              </div>
            </Link>
            <div className="flex flex-col items-end gap-1">
              <div className="tabular text-sm font-semibold">−{pkr(t.tx.amountPaisa)}</div>
              <Badge s={cust.displayStatus(t)} />
            </div>
            <Link to={`/c/proof/${t.txId}`} title="View payment proof" aria-label="View payment proof"
              className="rounded-lg p-2 text-fg-dim transition hover:bg-ink-700 hover:text-volt"><Icon name="shieldCheck" className="h-4 w-4" /></Link>
          </div>
        </motion.li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ allowance */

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
      setMsg({ k: 'success', t: `Reserved ${pkr(paisa)} — signed by the issuer and stored on this device.` });
      toast(`Reserved ${pkr(paisa)} for offline use`, 'success');
      await refresh();
    } catch (e: any) {
      setMsg({ k: 'error', t: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell role="customer" session={s} title="Offline allowance" back="/c">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle>Reserve offline spending</SectionTitle>
          <p className="-mt-2 text-xs leading-relaxed text-fg-muted">Funds are locked in your wallet and an issuer-signed allowance is bound to this device&apos;s key. Requires internet.</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="Wallet available" value={wallet ? pkr(wallet.balancePaisa) : '—'} />
            <Stat label="Offline remaining" value={off ? pkr(off.remainingPaisa) : '—'} tone="green" />
          </div>
          <label htmlFor="amt" className="mt-5 block text-xs font-medium text-fg-muted">Amount (PKR)</label>
          <input id="amt" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal"
            className="field tabular mt-1.5 text-2xl font-semibold" />
          <div className="mt-2 flex flex-wrap gap-2">
            {[1000, 2000, 5000].map((v) => (
              <button key={v} onClick={() => setAmount(String(v))}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${amount === String(v) ? 'border-volt/40 bg-volt/10 text-volt' : 'border-ink-600 bg-ink-800 text-fg-muted hover:text-fg'}`}>
                PKR {v.toLocaleString()}
              </button>
            ))}
          </div>
          <div className="mt-5">
            <Btn onClick={reserve} disabled={busy || !online} icon={online ? 'lock' : 'wifiOff'}>{busy ? 'Reserving…' : online ? 'Reserve allowance' : 'Go online to reserve'}</Btn>
          </div>
          {msg && <div className="mt-3"><Alert kind={msg.k}>{msg.t}</Alert></div>}
        </Card>

        <Card>
          <SectionTitle>Allowance details</SectionTitle>
          {!off ? <ListSkeleton /> : !off.allowances.length ? (
            <Empty icon="shield">No active allowance on this device</Empty>
          ) : (
            <ul className="space-y-3">
              {off.allowances.map((a) => (
                <li key={a.allowance.allowanceId} className="rounded-2xl border border-ink-700 bg-ink-900/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11px] text-fg-dim">{a.allowance.allowanceId.slice(0, 18)}…</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-volt"><Icon name="shieldCheck" className="h-3.5 w-3.5" />Issuer signed</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div><div className="text-fg-dim">Issued</div><div className="tabular mt-0.5 font-semibold">{pkr(a.allowance.amountPaisa)}</div></div>
                    <div><div className="text-fg-dim">Spent</div><div className="tabular mt-0.5 font-semibold">{pkr(a.spentPaisa)}</div></div>
                    <div><div className="text-fg-dim">Remaining</div><div className="tabular mt-0.5 font-semibold text-volt">{pkr(cust.remaining(a))}</div></div>
                  </div>
                  <div className="mt-3"><ProgressBar value={a.spentPaisa} max={a.allowance.amountPaisa} tone="amber" /></div>
                  <div className="mt-3 text-[11px] text-fg-dim">Expires {new Date(a.allowance.expiresAt).toLocaleString()} · key {a.allowance.kid}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Shell>
  );
}

/* ------------------------------------------------------------------ pay flow */

export function CustomerScan({ s }: { s: Session }) {
  const nav = useNavigate();
  const [err, setErr] = useState('');
  return (
    <Shell role="customer" session={s} title="Scan merchant QR" back="/c">
      <div className="mx-auto max-w-lg">
        <Card>
          <Scanner hint="Point your camera at the merchant's store QR or payment request. Works offline." onResult={(t) => {
            try {
              const req = cust.parseMerchantQR(t);
              nav('/c/confirm', { state: req });
            } catch (e: any) {
              setErr(e.message);
            }
          }} />
          {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
        </Card>
      </div>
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
  if (!req) {
    return <Shell role="customer" session={s} back="/c"><Alert kind="error">No merchant selected. <Link className="underline" to="/c/scan">Scan again</Link></Alert></Shell>;
  }

  const paisa = Math.round(Number(amount) * 100);
  const over = off ? paisa > off.remainingPaisa : false;
  const [pinOpen, setPinOpen] = useState(false);
  const signing = useRef(false);
  const pay = async () => {
    if (signing.current) return; // one signature per authorization
    signing.current = true;
    setPinOpen(false);
    setBusy(true);
    setErr('');
    try {
      const qr = await cust.createPayment(req, paisa, s.profile.id);
      nav(`/c/pay/${qr.tx.txId}`, { replace: true });
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
      signing.current = false;
    }
  };
  return (
    <Shell role="customer" session={s} title="Confirm payment" back="/c/scan">
      <div className="mx-auto max-w-lg space-y-4">
        <Card glass>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-volt text-lg font-bold text-ink-950">{req.merchantName[0]}</div>
            <div className="min-w-0">
              <div className="truncate font-semibold">{req.merchantName}</div>
              <div className="truncate font-mono text-[11px] text-fg-dim">{req.merchantId}{req.requestId ? ` · ${req.requestId}` : ''}</div>
            </div>
            <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-fg-dim">
              {req.static ? <><Icon name="store" className="h-3.5 w-3.5" />Store QR</> : <><Icon name="clock" className="h-3.5 w-3.5" />{req.expiresAt ? new Date(req.expiresAt).toLocaleTimeString() : ''}</>}
            </span>
          </div>
          <label htmlFor="pay-amt" className="mt-6 block text-xs font-medium text-fg-muted">Amount (PKR)</label>
          <input id="pay-amt" value={amount} disabled={!!req.amountPaisa} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" autoFocus
            className="field tabular mt-1.5 text-4xl font-semibold" />
          <div className="mt-3 space-y-2">
            <div className="flex justify-between text-xs"><span className="text-fg-dim">Offline allowance remaining</span><span className="tabular font-medium text-volt">{off ? pkr(off.remainingPaisa) : '—'}</span></div>
            {off && <ProgressBar value={Math.min(paisa || 0, off.remainingPaisa)} max={off.remainingPaisa || 1} tone={over ? 'amber' : 'volt'} />}
          </div>
          {over && <div className="mt-3"><Alert kind="error">Amount exceeds your remaining offline allowance.</Alert></div>}
          {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
          <div className="mt-5">
            <Btn onClick={() => setPinOpen(true)} disabled={busy || over || !(paisa > 0)} icon="key">{busy ? 'Signing…' : `Sign & pay ${paisa > 0 ? pkr(paisa) : ''}`}</Btn>
          </div>
          <p className="mt-3 text-center text-[11px] text-fg-dim">Authorized with your device PIN, signed on-device with ECDSA P-256. Your private key never leaves this device.</p>
        </Card>
        <PinSheet open={pinOpen} onClose={() => setPinOpen(false)} onAuthorized={pay} title={`Authorize ${pkr(paisa)} to ${req.merchantName}`} />
      </div>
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
  if (t === undefined) return <Shell role="customer" session={s} back="/c"><Spinner /></Shell>;
  if (!t) return <Shell role="customer" session={s} back="/c"><Alert kind="error">Transaction not found.</Alert></Shell>;
  return (
    <Shell role="customer" session={s} title="Payment" back="/c">
      <div className="grid gap-5 lg:grid-cols-5">
        <Card glass className="text-center lg:col-span-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">Pay {t.merchantName}</div>
          <div className="tabular mt-2 text-4xl font-semibold tracking-tight">{pkr(t.tx.amountPaisa)}</div>
          <div className="mt-3 flex justify-center gap-2"><Badge s={cust.displayStatus(t)} />{t.syncedAt && <Badge s={t.settlement} />}</div>
          {!t.syncedAt && <p className="mt-4 text-sm text-fg-muted">Show this QR to the merchant to scan.</p>}
          {t.status === 'VOIDED' ? (
            <p className="mt-6 text-sm text-fg-muted">This payment was released. Its QR code is no longer shown.</p>
          ) : (
            <div className="mt-6">{t.qr && <QR value={t.qr} size={300} />}</div>
          )}
          {t.reason && <div className="mt-4 text-left"><Alert kind={t.status === 'VOIDED' ? 'info' : 'error'}>{t.reason}</Alert></div>}
        </Card>
        <div className="space-y-4 lg:col-span-2">
          <Link to={`/c/proof/${t.txId}`}><Btn icon="shieldCheck">View payment proof</Btn></Link>
          <ReleaseCard s={s} t={t} onChange={setT} />
          {t.qr && t.status !== 'VOIDED' && <CopyBox text={t.qr} label="Copy payment code" />}
          <Card>
            <div className="divide-y divide-ink-700/70">
              <KV k="Transaction" v={t.txId} />
              <KV k="Allowance" v={t.tx.allowanceId} />
              <KV k="Created" v={new Date(t.createdAt).toLocaleString()} />
              <KV k="Expires" v={new Date(t.tx.expiry).toLocaleString()} />
              <KV k="Synced" v={t.syncedAt ? new Date(t.syncedAt).toLocaleString() : 'Not yet — uploads when online'} mono={false} />
              {t.releasedAt && <KV k="Hold released" v={new Date(t.releasedAt).toLocaleString()} mono={false} />}
            </div>
          </Card>
          <Link to="/c"><Btn variant="secondary">Done</Btn></Link>
        </div>
      </div>
    </Shell>
  );
}

/** Lets the customer release the allowance hold of a payment that no merchant claimed before it expired. */
function ReleaseCard({ s, t, onChange }: { s: Session; t: LocalTx; onChange: (t: LocalTx) => void }) {
  const online = useOnline();
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    db.getClockOffset().then(setOffset);
    const i = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(i);
  }, []);
  if (!cust.canRelease(t)) return null;
  const rejected = t.status === 'REJECTED';
  const at = cust.releasableAt(t);
  const ready = rejected || now + offset >= at.getTime();
  const release = async () => {
    setBusy(true);
    setErr('');
    try {
      const next = await cust.releaseHold(s, t.txId);
      onChange(next);
      toast(`${pkr(t.tx.amountPaisa)} returned to your offline allowance`, 'success');
    } catch (e: any) {
      setErr(e.message);
      const fresh = (await db.listTxs()).find((x) => x.txId === t.txId);
      if (fresh) onChange(fresh);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <SectionTitle>Allowance hold</SectionTitle>
      <p className="text-xs leading-relaxed text-fg-muted">
        {rejected
          ? 'The backend rejected this payment, so it was never charged. You can return the amount to your offline allowance.'
          : <>{pkr(t.tx.amountPaisa)} is held from your offline allowance until a merchant claims this payment. If the merchant never accepted it, you can release the hold after the QR expires{ready ? '.' : <> — available from <span className="tabular text-fg">{new Date(at.getTime() - offset).toLocaleTimeString()}</span>.</>}</>}
      </p>
      <div className="mt-3">
        <Btn variant="secondary" icon="refresh" disabled={!ready || !online || busy} onClick={release}>
          {busy ? 'Releasing…' : !ready ? 'Release available after expiry' : !online ? 'Go online to release' : 'Release hold'}
        </Btn>
      </div>
      {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
    </Card>
  );
}

/* ------------------------------------------------------------------ history / sync / proof */

export function CustomerHistory({ s }: { s: Session }) {
  const { txs, loaded } = useCustomerData(s);
  const total = txs.filter((t) => !t.releasedAt && t.status !== 'REJECTED' && t.status !== 'VOIDED').reduce((a, t) => a + t.tx.amountPaisa, 0);
  return (
    <Shell role="customer" session={s} title="Transaction history" back="/c">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Payments" value={txs.length} />
        <Stat label="Total spent" value={pkr(total)} />
        <Stat label="Awaiting sync" value={txs.filter((t) => !t.syncedAt).length} tone="amber" />
      </div>
      <Card>{loaded ? <TxList txs={txs} /> : <ListSkeleton />}</Card>
    </Shell>
  );
}

export function CustomerSync({ s }: { s: Session }) {
  const { online, txs, wallet, err, syncMsg, refresh } = useCustomerData(s);
  const [busy, setBusy] = useState(false);
  const pending = txs.filter((t) => !t.syncedAt);
  return (
    <Shell role="customer" session={s} title="Sync center" back="/c">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Connectivity" value={online ? 'Online' : 'Offline'} tone={online ? 'green' : 'amber'} />
        <Stat label="Upload queue" value={pending.length} tone={pending.length ? 'amber' : 'green'} />
        <Stat label="Reconciled" value={txs.filter((t) => t.status === 'RECONCILED').length} tone="aqua" />
        <Stat label="Last refresh" value={wallet ? new Date(wallet.fetchedAt).toLocaleTimeString() : 'Never'} />
      </div>
      <Card>
        <Btn disabled={!online || busy} icon="sync" onClick={async () => { setBusy(true); await refresh(); setBusy(false); }}>{busy ? 'Syncing…' : online ? 'Sync now' : 'Offline — sync paused'}</Btn>
        {err && <div className="mt-3"><Alert kind="error">{err}</Alert></div>}
        {syncMsg && <div className="mt-3"><Alert kind="success">{syncMsg}</Alert></div>}
      </Card>
      <Card>
        <SectionTitle>Records</SectionTitle>
        {!txs.length ? <Empty icon="sync">Nothing to sync</Empty> : (
          <ul className="divide-y divide-ink-700/60 text-xs">
            {txs.map((t) => (
              <li key={t.txId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <Link to={`/c/proof/${t.txId}`} className="font-mono text-fg-muted hover:text-volt">{t.txId.slice(0, 16)}…</Link>
                <span className="tabular font-semibold">{pkr(t.tx.amountPaisa)}</span>
                <span className="flex gap-1"><Badge s={cust.displayStatus(t)} />{t.syncedAt && <Badge s={t.settlement} />}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="max-w-xs"><Logout role="customer" /></div>
    </Shell>
  );
}

export function CustomerProof({ s }: { s: Session }) {
  const { txId } = useParams();
  const load = useCallback(async () => {
    const t = (await db.listTxs()).find((x) => x.txId === txId);
    return t ? proofForCustomer(s, t) : null;
  }, [s, txId]);
  return (
    <Shell role="customer" session={s} title="Payment proof" back="/c/history">
      <TrustLens load={load} />
    </Shell>
  );
}
