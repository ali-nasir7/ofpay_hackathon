import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Alert, AnimatedNumber, Badge, Btn, Card, ConnectivityPill, Empty, KV, Logo, Mark, Modal, ProgressBar, Reveal, SectionTitle, Skeleton, Stat, toast,
} from '../components/ui';
import { Icon, type IconName } from '../components/icons';
import { TrustLens } from '../components/TrustLens';
import * as db from '../lib/db';
import { registerDeviceKey, fetchWallet } from '../lib/customer';
import { provisionIssuerKey } from '../lib/merchant';
import { api, getApiBase, pkr, setApiBase } from '../lib/net';
import { proofForAdmin } from '../lib/proof';
import { clearPin } from '../lib/pin';
import { adminLogin, clearAdminToken, getAdminToken, isAuthError } from '../lib/admin';
import type { Role, Session } from '../lib/types';


export function ServerSetting() {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState(getApiBase());
  const [status, setStatus] = useState('');
  const test = async () => {
    setApiBase(val);
    setStatus('Checking…');
    try {
      await api('/api/health');
      setStatus('✓ Connected');
    } catch (e: any) {
      setStatus('✕ ' + e.message);
    }
  };
  return (
    <div className="text-xs text-fg-dim">
      <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 hover:text-fg-muted"><Icon name="server" className="h-3.5 w-3.5" />Server: {getApiBase() || 'same origin'}</button>
      {open && (
        <div className="mt-2 flex max-w-md flex-col gap-2 rounded-xl border border-ink-700 bg-ink-900 p-3 sm:flex-row">
          <input value={val} onChange={(e) => setVal(e.target.value)} placeholder="https://… or http://192.168.x.x:4000" aria-label="Server URL" className="field py-2 font-mono text-xs" />
          <button onClick={test} className="shrink-0 rounded-lg bg-volt px-3 py-2 font-semibold text-ink-950">Save &amp; test</button>
        </div>
      )}
      {open && status && <div className="mt-1.5">{status}</div>}
    </div>
  );
}

/* ================================================================== login */

export function Login() {
  const { role } = useParams() as { role: Role };
  const nav = useNavigate();
  const demo = role === 'customer' ? { u: 'ali', label: 'Customer — Ali' } : { u: 'restaurant', label: 'Merchant — Demo Restaurant' };
  const [username, setU] = useState(demo.u);
  const [password, setP] = useState('demo123');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      const s = await api<Session>('/api/auth/login', { body: { username, password, role } });
      await db.setSession(s);
      if (role === 'customer') {
        await clearPin(); // a password login resets the device payment PIN
        await registerDeviceKey(s);
        await fetchWallet(s);
      } else {
        await provisionIssuerKey();
      }
      toast(`Signed in as ${s.profile.name}`, 'success');
      nav(role === 'customer' ? '/c' : '/m', { replace: true });
    } catch (e: any) {
      setErr(e.message === 'You are offline' ? 'First login requires internet (to register device key / download issuer key).' : e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-bg relative grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden border-r border-ink-700/60 bg-ink-900/50 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="grid-lines pointer-events-none absolute inset-0" aria-hidden />
        <div className="pointer-events-none absolute -left-24 top-1/3 h-96 w-96 rounded-full bg-volt/10 blur-3xl" aria-hidden />
        <Link to="/" className="relative"><Logo /></Link>
        <div className="relative">
          <Mark size={72} animated />
          <h2 className="mt-8 max-w-md text-4xl font-semibold leading-[1.08]">{role === 'customer' ? 'Pay with confidence — even with no signal.' : 'Accept payments when the network won’t.'}</h2>
          <ul className="mt-8 space-y-3 text-sm text-fg-muted">
            {(role === 'customer'
              ? ['Reserve an offline allowance while online', 'Authorize with your device PIN', 'Signed on this device — keys never leave it']
              : ['Show one permanent store QR', 'Verify signed payments with zero network calls', 'Settlement reconciles automatically later']
            ).map((t) => <li key={t} className="flex items-center gap-2.5"><Icon name="check" className="h-4 w-4 text-volt" />{t}</li>)}
          </ul>
        </div>
        <p className="relative text-xs text-fg-dim">Prototype · simulated issuer &amp; settlement</p>
      </aside>
      <div className="relative flex items-center px-5 py-10">
      <div className="grid-lines pointer-events-none absolute inset-0 lg:hidden" aria-hidden />
      <Reveal className="relative mx-auto w-full max-w-sm">
        <div className="flex items-center justify-between">
          <Link to="/"><Logo /></Link>
          <ConnectivityPill compact />
        </div>
        <Card glass className="mt-6 !p-7">
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${role === 'customer' ? 'bg-volt text-ink-950' : 'border border-ink-600 bg-ink-800'}`}>
            <Icon name={role === 'customer' ? 'wallet' : 'store'} />
          </span>
          <div className="mt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">{role === 'customer' ? 'Customer wallet' : 'Merchant POS'}</div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Welcome back</h1>
          <form className="mt-6 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-fg-muted">Username</span>
              <input value={username} onChange={(e) => setU(e.target.value)} autoCapitalize="none" autoComplete="username" className="field" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-fg-muted">Password</span>
              <input value={password} onChange={(e) => setP(e.target.value)} type="password" autoComplete="current-password" className="field" />
            </label>
            {err && <Alert kind="error">{err}</Alert>}
            <div className="pt-1"><Btn type="submit" disabled={busy} icon="arrowRight">{busy ? 'Signing in…' : 'Sign in'}</Btn></div>
          </form>
          <div className="mt-5 rounded-xl border border-ink-700 bg-ink-900/60 p-3 text-xs text-fg-muted">
            Demo · <b className="text-fg">{demo.label}</b><br /><span className="font-mono">{demo.u} / demo123</span>
          </div>
        </Card>
        <p className="mt-4 text-center text-xs text-fg-dim">
          {role === 'customer' ? <>Are you a merchant? <Link to="/login/merchant" className="text-fg-muted underline hover:text-fg">Merchant login</Link></>
            : <>Paying instead? <Link to="/login/customer" className="text-fg-muted underline hover:text-fg">Customer login</Link></>}
        </p>
      </Reveal>
      </div>
    </div>
  );
}

/* ================================================================== back office */

interface RecData {
  summary: { total: number; byStatus: Record<string, number>; syncEvents: number };
  transactions: any[];
  events: any[];
  customers: any[];
  merchants: any[];
  allowances: any[];
}

function AdminFrame({ children, title, back }: { children: ReactNode; title: string; back?: string }) {
  return (
    <div className="app-bg min-h-screen">
      <header className="no-print sticky top-0 z-30 border-b border-ink-700/60 bg-ink-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {back ? <Link to={back} aria-label="Back" className="rounded-xl p-2 text-fg-muted hover:bg-ink-800 hover:text-fg"><Icon name="arrowLeft" /></Link> : <Link to="/"><Logo withText={false} /></Link>}
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold">{title}</div>
              <div className="text-[11px] text-fg-dim">Back office · simulated settlement</div>
            </div>
          </div>
          <ConnectivityPill compact />
        </div>
      </header>
      <motion.main initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">{children}</motion.main>
    </div>
  );
}

/** Only one side has synced and the record still needs the other side (released/rejected records need nothing). */
const isAwaiting = (t: any) => !(t.customerSynced && t.merchantSynced) && t.status !== 'VOIDED' && t.status !== 'REJECTED';

/** Requires an admin session (password checked by the backend) before rendering back-office pages. */
function AdminGate({ title, back, children }: { title: string; back?: string; children: (token: string, signOut: () => void) => ReactNode }) {
  const [token, setToken] = useState<string | null>(getAdminToken);
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const signOut = useCallback(() => { clearAdminToken(); setToken(null); }, []);
  if (token) return <>{children(token, signOut)}</>;
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      setToken(await adminLogin(password));
      setPassword('');
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AdminFrame title={title} back={back}>
      <Card glass className="mx-auto mt-6 w-full max-w-sm !p-7">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-ink-600 bg-ink-800"><Icon name="shield" /></span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">Back office sign-in</h1>
        <p className="mt-1 text-sm text-fg-muted">Reconciliation data and demo reset are restricted to operators.</p>
        <form className="mt-6 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-fg-muted">Admin password</span>
            <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" aria-label="Admin password" className="field" />
          </label>
          {err && <Alert kind="error">{err}</Alert>}
          <div className="pt-1"><Btn type="submit" disabled={busy || !password} icon="arrowRight">{busy ? 'Checking…' : 'Unlock back office'}</Btn></div>
        </form>
      </Card>
    </AdminFrame>
  );
}

export function Backoffice() {
  return <AdminGate title="Reconciliation console">{(token, signOut) => <BackofficeConsole token={token} signOut={signOut} />}</AdminGate>;
}

function BackofficeConsole({ token, signOut }: { token: string; signOut: () => void }) {
  const nav = useNavigate();
  const [data, setData] = useState<RecData | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'ALL' | 'RECONCILED' | 'REJECTED' | 'DISPUTED' | 'AWAITING'>('ALL');
  const [sel, setSel] = useState<any | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const load = useCallback(() => api<RecData>('/api/reconciliation', { token })
    .then((d) => { setData(d); setErr(''); })
    .catch((e) => (isAuthError(e) ? signOut() : setErr(e.message))), [token, signOut]);
  useEffect(() => {
    load();
    const i = setInterval(load, 4000);
    return () => clearInterval(i);
  }, [load]);

  const reset = async () => {
    try {
      await api('/api/demo/reset', { method: 'POST', body: {}, token });
      await db.wipeRole('customer');
      await db.wipeRole('merchant');
      await db.clearSession('customer');
      await db.clearSession('merchant');
      toast('Demo reset: Ali has PKR 10,000 again', 'success');
      setConfirmReset(false);
      load();
    } catch (e: any) {
      if (isAuthError(e)) return signOut();
      setErr(e.message);
    }
  };

  const txs = data?.transactions ?? [];
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return txs.filter((t) => {
      if (status === 'AWAITING' ? !isAwaiting(t) : status !== 'ALL' && t.status !== status) return false;
      return !needle || [t.id, t.customerId, t.merchantId, t.reason ?? ''].some((v: string) => v.toLowerCase().includes(needle));
    });
  }, [txs, q, status]);

  const reconciledVol = txs.filter((t) => t.status === 'RECONCILED').reduce((a, t) => a + t.amountPaisa, 0);
  const awaiting = txs.filter(isAwaiting).length;
  const issues = txs.filter((t) => t.status === 'REJECTED' || t.status === 'DISPUTED').length;

  return (
    <AdminFrame title="Reconciliation console">
      {err && <Alert kind="error">{err}</Alert>}
      {!data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Synced transactions" value={<AnimatedNumber value={data.summary.total} format={(n) => String(n)} />} hint={`${data.summary.syncEvents} sync events`} />
            <Stat label="Reconciled volume" value={<AnimatedNumber value={reconciledVol} format={pkr} />} tone="aqua" hint="Simulated settlement" />
            <Stat label="Awaiting counterparty" value={awaiting} tone={awaiting ? 'amber' : 'green'} hint="Only one side has synced" />
            <Stat label="Rejected / conflict" value={issues} tone={issues ? 'red' : 'green'} hint="Not settled" />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card>
              <SectionTitle>Reconciliation status</SectionTitle>
              <Donut data={[
                { k: 'RECONCILED', v: data.summary.byStatus.RECONCILED ?? 0, c: '#38d6f0' },
                { k: 'DISPUTED', v: data.summary.byStatus.DISPUTED ?? 0, c: '#f59e0b' },
                { k: 'REJECTED', v: data.summary.byStatus.REJECTED ?? 0, c: '#ef4444' },
                { k: 'SYNC_PENDING', v: data.summary.byStatus.SYNC_PENDING ?? 0, c: '#c6f432' },
                { k: 'VOIDED', v: data.summary.byStatus.VOIDED ?? 0, c: '#66738c' },
              ]} />
            </Card>
            <Card className="lg:col-span-2">
              <SectionTitle>Payment volume by signing hour <span className="ml-1 font-normal text-fg-dim">· last 12h, synced records</span></SectionTitle>
              <HourBars txs={txs} />
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <SectionTitle>Transactions</SectionTitle>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <label className="relative flex-1">
                  <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-dim" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tx ID, customer, merchant, reason" aria-label="Search transactions" className="field py-2.5 pl-9 text-sm" />
                </label>
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Status filter">
                  {(['ALL', 'RECONCILED', 'AWAITING', 'DISPUTED', 'REJECTED'] as const).map((f) => (
                    <button key={f} role="tab" aria-selected={status === f} onClick={() => setStatus(f)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${status === f ? 'border-volt/40 bg-volt/10 text-volt' : 'border-ink-600 bg-ink-800 text-fg-muted hover:text-fg'}`}>
                      {f === 'ALL' ? 'All' : f === 'AWAITING' ? 'Awaiting' : f === 'DISPUTED' ? 'Conflict' : f[0] + f.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>
              </div>
              {!filtered.length ? <Empty icon="search">{txs.length ? 'No transactions match your filters' : 'No synced transactions yet'}</Empty> : (
                <div className="-mx-5 overflow-x-auto px-5">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="text-[10px] uppercase tracking-wider text-fg-dim">
                      <tr><th className="pb-2 font-medium">Transaction</th><th className="font-medium">Customer → Merchant</th><th className="font-medium">Amount</th><th className="font-medium">Status</th><th className="font-medium">Synced</th><th /></tr>
                    </thead>
                    <tbody className="divide-y divide-ink-700/60">
                      {filtered.map((t) => (
                        <tr key={t.id} onClick={() => setSel(t)} className="cursor-pointer transition hover:bg-ink-800/60">
                          <td className="py-3 font-mono text-fg-muted">{t.id.slice(0, 14)}…</td>
                          <td className="text-fg-muted">{t.customerId} → {t.merchantId.replace('merch_', '')}</td>
                          <td className="tabular font-semibold">{pkr(t.amountPaisa)}</td>
                          <td><Badge s={t.status} /></td>
                          <td className="text-fg-dim">{t.customerSynced ? 'C' : '–'} / {t.merchantSynced ? 'M' : '–'}</td>
                          <td className="text-right">
                            <button onClick={(e) => { e.stopPropagation(); nav(`/admin/proof/${t.id}`); }} title="View payment proof" aria-label="View payment proof"
                              className="rounded-lg p-1.5 text-fg-dim hover:bg-ink-700 hover:text-volt"><Icon name="shieldCheck" className="h-4 w-4" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <div className="space-y-5">
              <Card>
                <SectionTitle>Accounts</SectionTitle>
                <ul className="space-y-3 text-xs">
                  {data.customers.map((c) => (
                    <li key={c.id} className="rounded-xl border border-ink-700 bg-ink-900/60 p-3">
                      <div className="flex justify-between"><span className="font-medium text-fg">{c.name}</span><span className="text-fg-dim">customer</span></div>
                      <div className="mt-1.5 flex justify-between text-fg-muted"><span>Available</span><span className="tabular">{pkr(c.balancePaisa)}</span></div>
                      <div className="flex justify-between text-fg-muted"><span>Reserved offline</span><span className="tabular">{pkr(c.reservedPaisa)}</span></div>
                    </li>
                  ))}
                  {data.merchants.map((m) => (
                    <li key={m.id} className="rounded-xl border border-ink-700 bg-ink-900/60 p-3">
                      <div className="flex justify-between"><span className="font-medium text-fg">{m.name}</span><span className="text-fg-dim">merchant</span></div>
                      <div className="mt-1.5 flex justify-between text-fg-muted"><span>Settled (simulated)</span><span className="tabular text-aqua">{pkr(m.settledBalancePaisa)}</span></div>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card>
                <SectionTitle>Allowance utilization</SectionTitle>
                {!data.allowances.length ? <Empty icon="shield">None issued</Empty> : (
                  <ul className="space-y-3 text-xs">
                    {data.allowances.map((a) => (
                      <li key={a.id}>
                        <div className="mb-1.5 flex justify-between"><span className="font-mono text-fg-dim">{a.id.slice(0, 14)}…</span><span className="tabular text-fg-muted">{pkr(a.spentPaisa)} / {pkr(a.amountPaisa)}</span></div>
                        <ProgressBar value={a.spentPaisa} max={a.amountPaisa} />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>

          <Card>
            <SectionTitle>Sync log</SectionTitle>
            {!data.events.length ? <Empty icon="sync">No sync events yet</Empty> : (
              <ul className="max-h-72 space-y-1 overflow-auto text-xs">
                {data.events.map((e) => (
                  <li key={e.id} className="grid grid-cols-[70px_80px_1fr] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-ink-800/60 sm:grid-cols-[80px_90px_150px_150px_1fr]">
                    <span className="tabular text-fg-dim">{new Date(e.createdAt).toLocaleTimeString()}</span>
                    <span className={`font-semibold ${e.source === 'MERCHANT' ? 'text-aqua' : 'text-volt'}`}>{e.source}</span>
                    <span className="hidden font-mono text-fg-muted sm:block">{e.txId.slice(0, 16)}…</span>
                    <span className="font-medium text-fg">{e.result.replace(/_/g, ' ')}</span>
                    <span className="hidden truncate text-fg-dim sm:block">{e.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-2xl text-xs leading-relaxed text-fg-dim">
              Software-only offline payments cannot prevent double-spending globally while devices are disconnected. Overspend is bounded by the reserved
              allowance and surfaces here as a conflict after sync. No real bank is involved.
            </p>
            <div className="flex w-full flex-col gap-2 sm:w-56">
              <Btn variant="danger" icon="refresh" onClick={() => setConfirmReset(true)}>Reset demo data</Btn>
              <Btn variant="ghost" icon="logout" onClick={signOut}>Sign out of back office</Btn>
            </div>
          </div>
        </>
      )}

      <Modal open={!!sel} onClose={() => setSel(null)} title="Transaction details">
        {sel && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="tabular text-3xl font-semibold">{pkr(sel.amountPaisa)}</div>
              <div className="flex gap-1.5"><Badge s={sel.status} /><Badge s={sel.settlement} /></div>
            </div>
            {sel.reason && <Alert kind="error">{sel.reason}</Alert>}
            <div className="divide-y divide-ink-700/70">
              <KV k="Transaction ID" v={sel.id} />
              <KV k="Customer" v={sel.customerId} />
              <KV k="Merchant" v={sel.merchantId} />
              <KV k="Allowance" v={sel.allowanceId} />
              <KV k="Signed at" v={new Date(sel.txTimestamp).toLocaleString()} />
              <KV k="First received" v={new Date(sel.createdAt).toLocaleString()} />
              <KV k="Customer synced" v={sel.customerSynced ? 'Yes' : 'No'} mono={false} />
              <KV k="Merchant synced" v={sel.merchantSynced ? 'Yes' : 'No'} mono={false} />
            </div>
            <Btn icon="shieldCheck" onClick={() => nav(`/admin/proof/${sel.id}`)}>View payment proof</Btn>
          </div>
        )}
      </Modal>

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset demo data?">
        <p className="text-sm text-fg-muted">This clears demo transactions, allowances and the sync log on the server and restores demo balances (Ali back to PKR 10,000). Accounts and login credentials are not changed. Local data in this browser is cleared; other devices keep theirs until they log out.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Btn variant="secondary" onClick={() => setConfirmReset(false)}>Cancel</Btn>
          <Btn variant="danger" onClick={reset}>Reset</Btn>
        </div>
      </Modal>
    </AdminFrame>
  );
}

function Donut({ data }: { data: { k: string; v: number; c: string }[] }) {
  const total = data.reduce((a, d) => a + d.v, 0);
  const r = 52;
  const C = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex items-center gap-6">
      <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Reconciliation status distribution" className="shrink-0">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--color-ink-700)" strokeWidth="14" />
        {total > 0 && data.filter((d) => d.v).map((d) => {
          const len = (d.v / total) * C;
          const el = (
            <motion.circle key={d.k} cx="70" cy="70" r={r} fill="none" stroke={d.c} strokeWidth="14" transform="rotate(-90 70 70)"
              strokeDasharray={`${len} ${C - len}`} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: -acc }} transition={{ duration: 0.9 }} />
          );
          acc += len;
          return el;
        })}
        <text x="70" y="68" textAnchor="middle" className="fill-fg text-2xl font-semibold">{total}</text>
        <text x="70" y="86" textAnchor="middle" className="fill-fg-dim text-[10px] uppercase tracking-wider">records</text>
      </svg>
      <ul className="space-y-2 text-xs">
        {data.map((d) => (
          <li key={d.k} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: d.c }} />
            <span className="text-fg-muted">{({ DISPUTED: 'Conflict', SYNC_PENDING: 'Held · awaiting merchant', VOIDED: 'Released' } as Record<string, string>)[d.k] ?? d.k[0] + d.k.slice(1).toLowerCase()}</span>
            <span className="tabular ml-auto pl-4 font-semibold">{d.v}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HourBars({ txs }: { txs: any[] }) {
  const now = new Date();
  const buckets = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() - (11 - i));
    return { start, sum: 0, n: 0 };
  });
  for (const t of txs) {
    const ts = new Date(t.txTimestamp).getTime();
    const b = buckets.find((x) => ts >= x.start.getTime() && ts < x.start.getTime() + 3600_000);
    if (b) { b.sum += t.amountPaisa; b.n++; }
  }
  const max = Math.max(...buckets.map((b) => b.sum), 1);
  if (!buckets.some((b) => b.n)) return <Empty icon="activity">No synced payments in the last 12 hours</Empty>;
  return (
    <div>
      <div className="flex h-40 items-end gap-1.5">
        {buckets.map((b, i) => (
          <div key={i} className="group relative flex h-full flex-1 flex-col justify-end">
            <motion.div className={`w-full rounded-t-md ${b.sum ? 'bg-gradient-to-t from-volt-deep to-volt' : 'bg-ink-700'}`}
              initial={{ height: 0 }} animate={{ height: `${Math.max(b.sum ? (b.sum / max) * 100 : 2, 2)}%` }} transition={{ duration: 0.7, delay: i * 0.03 }} />
            {b.n > 0 && (
              <span className="pointer-events-none absolute -top-8 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-ink-600 bg-ink-800 px-2 py-1 text-[10px] group-hover:block">
                {pkr(b.sum)} · {b.n} tx
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5 text-[10px] text-fg-dim">
        {buckets.map((b, i) => <span key={i} className="flex-1 text-center">{i % 2 === 0 ? b.start.getHours().toString().padStart(2, '0') : ''}</span>)}
      </div>
    </div>
  );
}

export function AdminProof() {
  return <AdminGate title="Payment proof" back="/admin">{(token, signOut) => <AdminProofView token={token} signOut={signOut} />}</AdminGate>;
}

function AdminProofView({ token, signOut }: { token: string; signOut: () => void }) {
  const { txId } = useParams();
  const load = useCallback(async () => {
    try {
      const d = await api<RecData>('/api/reconciliation', { token });
      const t = d.transactions.find((x) => x.id === txId);
      return t ? proofForAdmin(t, d.events) : null;
    } catch (e) {
      if (isAuthError(e)) signOut();
      throw e;
    }
  }, [txId, token, signOut]);
  return (
    <AdminFrame title="Payment proof" back="/admin">
      <TrustLens load={load} />
    </AdminFrame>
  );
}

export function Logout({ role }: { role: Role }) {
  const nav = useNavigate();
  return (
    <Btn variant="ghost" icon="logout" onClick={async () => { await db.clearSession(role); nav('/'); }}>Log out</Btn>
  );
}
