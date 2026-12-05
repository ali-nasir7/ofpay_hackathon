import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import { setSimulatedOffline, isSimulatedOffline, useOnline } from '../lib/net';
import * as db from '../lib/db';
import type { Role, Session } from '../lib/types';

export function useSession(role: Role) {
  const [s, setS] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    db.getSession(role).then((v) => setS(v ?? null));
  }, [role]);
  return s;
}

export function RequireSession({ role, children }: { role: Role; children: (s: Session) => ReactNode }) {
  const s = useSession(role);
  if (s === undefined) return <Spinner label="Loading…" />;
  if (s === null) return <Navigate to={`/login/${role}`} replace />;
  return <>{children(s)}</>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-navy-700" />
      {label}
    </div>
  );
}

export function ConnectivityPill() {
  const online = useOnline();
  const sim = isSimulatedOffline();
  return (
    <button
      onClick={() => setSimulatedOffline(!sim)}
      title="Toggle simulated offline mode"
      className={`flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${
        online ? 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30' : 'bg-amber-400/10 text-amber-300 ring-amber-400/40'
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${online ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'}`} />
      {online ? 'Online' : sim ? 'Offline (simulated)' : 'Offline'}
    </button>
  );
}

export function Shell({
  role, session, title, back, children,
}: { role: Role; session: Session; title?: string; back?: string; children: ReactNode }) {
  const nav = useNavigate();
  const base = role === 'customer' ? '/c' : '/m';
  return (
    <div className="mx-auto min-h-screen max-w-md bg-slate-100 pb-24">
      <header className="bg-navy-900 px-5 pb-5 pt-5 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {back ? (
              <button onClick={() => nav(back)} className="-ml-1 mr-1 rounded-lg px-2 py-1 text-lg text-white/80 hover:bg-white/10">←</button>
            ) : (
              <img src="/icon.svg" className="h-7 w-7" alt="" />
            )}
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-white/50">{role === 'customer' ? 'OfflinePay Wallet' : 'OfflinePay Merchant'}</div>
              <div className="text-base font-semibold leading-tight">{title ?? session.profile.name}</div>
            </div>
          </div>
          <ConnectivityPill />
        </div>
      </header>
      <main className="space-y-4 px-4 pt-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md justify-around border-t border-slate-200 bg-white/95 py-2 text-xs font-medium text-slate-500 backdrop-blur">
        {(role === 'customer'
          ? [['Home', '/c'], ['Pay', '/c/scan'], ['Allowance', '/c/allowance'], ['History', '/c/history'], ['Sync', '/c/sync']]
          : [['Home', '/m'], ['Receive', '/m/receive'], ['Scan', '/m/scan'], ['History', '/m/history'], ['Sync', '/m/sync']]
        ).map(([l, to]) => (
          <Link key={to} to={to} className="rounded-lg px-3 py-1.5 hover:bg-slate-100 hover:text-navy-900">{l}</Link>
        ))}
      </nav>
      <span className="hidden">{base}</span>
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 ${className}`}>{children}</section>;
}

export function Btn({
  children, onClick, variant = 'primary', disabled, type = 'button', className = '',
}: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'success' | 'ghost' | 'danger';
  disabled?: boolean; type?: 'button' | 'submit'; className?: string;
}) {
  const styles = {
    primary: 'bg-navy-900 text-white hover:bg-navy-800',
    secondary: 'bg-white text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
    ghost: 'text-navy-800 hover:bg-slate-100',
    danger: 'bg-white text-red-600 ring-1 ring-red-200 hover:bg-red-50',
  }[variant];
  return (
    <button type={type} disabled={disabled} onClick={onClick}
      className={`w-full rounded-xl px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}>
      {children}
    </button>
  );
}

const STATUS_STYLE: Record<string, string> = {
  CREATED: 'bg-slate-100 text-slate-700 ring-slate-300',
  OFFLINE_VERIFIED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SYNC_PENDING: 'bg-amber-50 text-amber-700 ring-amber-200',
  PENDING: 'bg-amber-50 text-amber-700 ring-amber-200',
  RECONCILED: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SETTLED_SIMULATED: 'bg-sky-50 text-sky-700 ring-sky-200',
  REJECTED: 'bg-red-50 text-red-700 ring-red-200',
  DISPUTED: 'bg-red-50 text-red-700 ring-red-200',
  HELD: 'bg-red-50 text-red-700 ring-red-200',
};
export function Badge({ s }: { s: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ring-1 ${STATUS_STYLE[s] ?? STATUS_STYLE.CREATED}`}>
      {s.replace(/_/g, ' ')}
    </span>
  );
}

export function Alert({ kind, children }: { kind: 'error' | 'info' | 'warn' | 'success'; children: ReactNode }) {
  const s = {
    error: 'bg-red-50 text-red-800 ring-red-200',
    info: 'bg-sky-50 text-sky-800 ring-sky-200',
    warn: 'bg-amber-50 text-amber-900 ring-amber-200',
    success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  }[kind];
  return <div className={`rounded-xl px-4 py-3 text-sm ring-1 ${s}`}>{children}</div>;
}

export function QR({ value, size = 280 }: { value: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    QRCode.toDataURL(value, { errorCorrectionLevel: 'L', margin: 1, width: size * 2, color: { dark: '#0b1530', light: '#ffffff' } })
      .then(setUrl)
      .catch(() => setUrl(''));
  }, [value, size]);
  return url ? (
    <img src={url} width={size} height={size} alt="QR code" className="mx-auto rounded-xl bg-white p-2 ring-1 ring-slate-200" />
  ) : (
    <Spinner />
  );
}

export function CopyBox({ text, label = 'Copy code' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="space-y-2">
      <Btn variant="secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { /* fallback below */ }
        setDone(true); setTimeout(() => setDone(false), 1500);
      }}>{done ? 'Copied ✓' : label}</Btn>
      <details className="text-xs text-slate-500">
        <summary className="cursor-pointer">Show raw payload ({text.length} chars)</summary>
        <textarea readOnly value={text} className="mt-2 h-28 w-full rounded-lg bg-slate-50 p-2 font-mono text-[10px]" onFocus={(e) => e.target.select()} />
      </details>
    </div>
  );
}

/** Camera scanner with image-upload and paste fallbacks (camera needs HTTPS or localhost). */
export function Scanner({ onResult, hint }: { onResult: (text: string) => void; hint?: string }) {
  const [mode, setMode] = useState<'camera' | 'paste'>('camera');
  const [err, setErr] = useState('');
  const [paste, setPaste] = useState('');
  const ref = useRef<Html5Qrcode | null>(null);
  const done = useRef(false);
  const id = 'qr-reader';

  useEffect(() => {
    if (mode !== 'camera') return;
    done.current = false;
    const q = new Html5Qrcode(id, false);
    ref.current = q;
    q.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (text) => {
      if (done.current) return;
      done.current = true;
      q.stop().catch(() => {}).finally(() => onResult(text));
    }, () => {}).catch((e) => setErr(String(e?.message || e) + ' — use image upload or paste instead.'));
    return () => {
      if (q.isScanning) q.stop().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const onFile = async (f: File) => {
    setErr('');
    try {
      const q = ref.current ?? new Html5Qrcode(id, false);
      if (q.isScanning) await q.stop();
      const text = await q.scanFile(f, false);
      onResult(text);
    } catch {
      setErr('No readable QR code found in that image.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200 p-1 text-sm font-semibold">
        {(['camera', 'paste'] as const).map((m) => (
          <button key={m} onClick={() => { setErr(''); setMode(m); }}
            className={`rounded-lg py-2 ${mode === m ? 'bg-white text-navy-900 shadow' : 'text-slate-600'}`}>
            {m === 'camera' ? 'Camera / Image' : 'Paste code'}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {mode === 'camera' ? (
        <>
          <div id={id} className="min-h-64 overflow-hidden rounded-xl bg-navy-950" />
          <label className="block cursor-pointer rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-center text-sm font-medium text-slate-600 hover:bg-slate-50">
            Upload QR screenshot
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        </>
      ) : (
        <>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='Paste the QR payload ({"t":"OP…)'
            className="h-36 w-full rounded-xl bg-white p-3 font-mono text-xs ring-1 ring-slate-300 focus:outline-none focus:ring-navy-700" />
          <Btn disabled={!paste.trim()} onClick={() => onResult(paste)}>Use this code</Btn>
        </>
      )}
      {err && <Alert kind="warn">{err}</Alert>}
    </div>
  );
}

export function Stat({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'green' | 'amber' }) {
  const c = tone === 'green' ? 'text-emerald-600' : tone === 'amber' ? 'text-amber-600' : 'text-navy-900';
  return (
    <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`tabular mt-1 text-lg font-bold ${c}`}>{value}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">{children}</div>;
}
