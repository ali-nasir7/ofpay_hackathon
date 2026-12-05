import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, Badge, Btn, Card, ConnectivityPill, Spinner } from '../components/ui';
import * as db from '../lib/db';
import { registerDeviceKey, fetchWallet } from '../lib/customer';
import { provisionIssuerKey } from '../lib/merchant';
import { api, getApiBase, pkr, setApiBase } from '../lib/net';
import type { Role, Session } from '../lib/types';

export function Landing() {
  return (
    <div className="flex min-h-screen flex-col bg-navy-900 text-white">
      <div className="mx-auto w-full max-w-md flex-1 px-6 pt-14">
        <div className="flex items-center justify-between">
          <img src="/icon.svg" className="h-12 w-12" alt="" />
          <ConnectivityPill />
        </div>
        <h1 className="mt-8 text-4xl font-bold leading-tight">Pay in person.<br /><span className="text-emerald-400">Even offline.</span></h1>
        <p className="mt-4 text-sm leading-relaxed text-white/60">
          Signed offline allowances, on-device ECDSA signatures and local merchant verification. Settlement is reconciled when devices reconnect.
        </p>
        <div className="mt-10 space-y-3">
          <Link to="/c" className="block rounded-2xl bg-white p-5 text-navy-900 transition hover:translate-x-1">
            <div className="text-xs font-semibold uppercase tracking-widest text-slate-500">Customer</div>
            <div className="mt-1 text-lg font-bold">Open wallet →</div>
          </Link>
          <Link to="/m" className="block rounded-2xl bg-emerald-500 p-5 text-white transition hover:translate-x-1">
            <div className="text-xs font-semibold uppercase tracking-widest text-emerald-100">Merchant</div>
            <div className="mt-1 text-lg font-bold">Open point of sale →</div>
          </Link>
          <Link to="/admin" className="block rounded-2xl bg-white/5 p-4 text-sm text-white/70 ring-1 ring-white/10 hover:bg-white/10">Back-office reconciliation →</Link>
        </div>
        <ServerSetting />
      </div>
      <p className="px-6 py-6 text-center text-[11px] text-white/40">Demo MVP · simulated issuer &amp; settlement · not connected to any bank</p>
    </div>
  );
}

function ServerSetting() {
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
    <div className="mt-6 text-xs text-white/50">
      <button onClick={() => setOpen(!open)} className="underline">Server: {getApiBase() || 'same origin'}</button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
          <input value={val} onChange={(e) => setVal(e.target.value)} placeholder="http://192.168.x.x:4000"
            className="w-full rounded-lg bg-white/10 px-3 py-2 font-mono text-white placeholder:text-white/30 focus:outline-none" />
          <button onClick={test} className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-white">Save &amp; test</button>
          {status && <div>{status}</div>}
        </div>
      )}
    </div>
  );
}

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
        await registerDeviceKey(s);
        await fetchWallet(s);
      } else {
        await provisionIssuerKey();
      }
      nav(role === 'customer' ? '/c' : '/m', { replace: true });
    } catch (e: any) {
      setErr(e.message === 'You are offline' ? 'First login requires internet (to register device key / download issuer key).' : e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center bg-navy-900 px-5">
      <div className="mx-auto w-full max-w-sm">
        <Link to="/" className="text-sm text-white/50">← OfflinePay</Link>
        <Card className="mt-4">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-500">{role === 'customer' ? 'Customer login' : 'Merchant login'}</div>
          <h1 className="mt-1 text-2xl font-bold text-navy-900">Welcome back</h1>
          <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <input value={username} onChange={(e) => setU(e.target.value)} placeholder="Username" autoCapitalize="none"
              className="w-full rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-300 focus:outline-none focus:ring-navy-700" />
            <input value={password} onChange={(e) => setP(e.target.value)} type="password" placeholder="Password"
              className="w-full rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-300 focus:outline-none focus:ring-navy-700" />
            {err && <Alert kind="error">{err}</Alert>}
            <Btn type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
          </form>
          <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            Demo: <b>{demo.label}</b> · <span className="font-mono">{demo.u} / demo123</span>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function Backoffice() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api('/api/reconciliation').then(setData).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    const i = setInterval(load, 4000);
    return () => clearInterval(i);
  }, []);

  const reset = async () => {
    if (!confirm('Reset all demo data on the server and this browser?')) return;
    try {
      await api('/api/demo/reset', { method: 'POST', body: {} });
      await db.wipeRole('customer');
      await db.wipeRole('merchant');
      await db.clearSession('customer');
      await db.clearSession('merchant');
      setMsg('Demo reset: Ali has PKR 10,000 again. Local data on this browser cleared — clear other devices from their Sync pages by logging out.');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-navy-900 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div>
            <Link to="/" className="text-xs text-white/50">← OfflinePay</Link>
            <h1 className="text-xl font-bold">Back-office reconciliation <span className="ml-2 rounded bg-amber-400/20 px-2 py-0.5 text-xs text-amber-300">SIMULATED SETTLEMENT</span></h1>
          </div>
          <ConnectivityPill />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 p-4">
        {err && <Alert kind="error">{err}</Alert>}
        {msg && <Alert kind="success">{msg}</Alert>}
        {!data ? <Spinner label="Loading…" /> : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {['RECONCILED', 'DISPUTED', 'REJECTED'].map((k) => (
                <Card key={k}><div className="text-xs text-slate-500">{k}</div><div className="text-3xl font-bold text-navy-900">{data.summary.byStatus[k] ?? 0}</div></Card>
              ))}
              <Card><div className="text-xs text-slate-500">Sync events</div><div className="text-3xl font-bold text-navy-900">{data.summary.syncEvents}</div></Card>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <h2 className="mb-2 font-semibold">Accounts</h2>
                {data.customers.map((c: any) => (
                  <div key={c.id} className="flex justify-between py-1 text-sm"><span>{c.name} (customer)</span><span className="tabular">{pkr(c.balancePaisa)} avail · {pkr(c.reservedPaisa)} reserved</span></div>
                ))}
                {data.merchants.map((m: any) => (
                  <div key={m.id} className="flex justify-between py-1 text-sm"><span>{m.name} (merchant)</span><span className="tabular">{pkr(m.settledBalancePaisa)} settled</span></div>
                ))}
              </Card>
              <Card>
                <h2 className="mb-2 font-semibold">Allowances</h2>
                {!data.allowances.length && <div className="text-sm text-slate-500">None issued</div>}
                {data.allowances.map((a: any) => (
                  <div key={a.id} className="flex justify-between py-1 text-xs"><span className="font-mono">{a.id.slice(0, 18)}…</span><span className="tabular">{pkr(a.spentPaisa)} / {pkr(a.amountPaisa)}</span></div>
                ))}
              </Card>
            </div>
            <Card>
              <h2 className="mb-2 font-semibold">Transactions</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500"><tr><th className="py-2">Tx</th><th>Customer</th><th>Merchant</th><th>Amount</th><th>Status</th><th>Settlement</th><th>Cust/Merch synced</th><th>Reason</th></tr></thead>
                  <tbody>
                    {data.transactions.map((t: any) => (
                      <tr key={t.id} className="border-t border-slate-100">
                        <td className="py-2 font-mono">{t.id.slice(0, 14)}…</td><td>{t.customerId}</td><td>{t.merchantId}</td>
                        <td className="tabular">{pkr(t.amountPaisa)}</td><td><Badge s={t.status} /></td><td><Badge s={t.settlement} /></td>
                        <td>{t.customerSynced ? '✓' : '—'} / {t.merchantSynced ? '✓' : '—'}</td><td className="text-red-600">{t.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!data.transactions.length && <div className="py-6 text-center text-sm text-slate-500">No synced transactions yet</div>}
              </div>
            </Card>
            <Card>
              <h2 className="mb-2 font-semibold">Sync log</h2>
              <ul className="max-h-64 overflow-auto text-xs">
                {data.events.map((e: any) => (
                  <li key={e.id} className="flex gap-3 border-t border-slate-100 py-1">
                    <span className="text-slate-400">{new Date(e.createdAt).toLocaleTimeString()}</span>
                    <span className="w-20 font-semibold">{e.source}</span>
                    <span className="font-mono">{e.txId.slice(0, 14)}…</span>
                    <span className="font-semibold">{e.result}</span>
                    <span className="text-slate-500">{e.detail}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <div className="max-w-xs"><Btn variant="danger" onClick={reset}>Reset demo data</Btn></div>
            <p className="text-xs text-slate-500">
              Limitations: software-only offline payments cannot prevent double-spending globally while devices are disconnected. Overspend is bounded by the
              reserved allowance and detected here as DISPUTED after sync. No real bank is involved.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

export function Logout({ role }: { role: Role }) {
  const nav = useNavigate();
  return (
    <Btn variant="ghost" onClick={async () => { await db.clearSession(role); nav('/'); }}>Log out</Btn>
  );
}
