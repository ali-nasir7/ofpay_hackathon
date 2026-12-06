import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, useNavigate } from 'react-router-dom';
import { AnimatePresence, animate, motion, useReducedMotion } from 'framer-motion';
import QRCode from 'qrcode';
import { Html5Qrcode } from 'html5-qrcode';
import { setSimulatedOffline, isSimulatedOffline, useOnline } from '../lib/net';
import * as db from '../lib/db';
import type { Role, Session } from '../lib/types';
import { Icon, type IconName } from './icons';

/* ------------------------------------------------------------------ session */

export function useSession(role: Role) {
  const [s, setS] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    db.getSession(role).then((v) => setS(v ?? null));
  }, [role]);
  return s;
}

export function RequireSession({ role, children }: { role: Role; children: (s: Session) => ReactNode }) {
  const s = useSession(role);
  if (s === undefined) return <div className="app-bg min-h-screen"><Spinner label="Loading…" /></div>;
  if (s === null) return <Navigate to={`/login/${role}`} replace />;
  return <>{children(s)}</>;
}

/* ------------------------------------------------------------------ brand */

export function Logo({ size = 32, withText = true }: { size?: number; withText?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
        <rect width="40" height="40" rx="11" fill="#0e172c" stroke="rgb(255 255 255 / 0.1)" />
        <path d="M12 20a8 8 0 1 1 16 0a8 8 0 1 1-16 0z" fill="none" stroke="#c6f432" strokeWidth="3" />
        <path d="M16.6 20.2l2.4 2.4 4.6-5" fill="none" stroke="#f4f7fb" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {withText && <span className="text-[15px] font-semibold tracking-tight text-fg">Offline<span className="text-volt">Pay</span></span>}
    </span>
  );
}

/* ------------------------------------------------------------------ feedback */

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-fg-muted" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink-600 border-t-volt" />
      {label}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-xl ${className}`} aria-hidden />;
}

export function Alert({ kind, children }: { kind: 'error' | 'info' | 'warn' | 'success'; children: ReactNode }) {
  const s = {
    error: 'border-red-500/30 bg-red-500/10 text-red-200',
    info: 'border-aqua/25 bg-aqua/10 text-cyan-100',
    warn: 'border-amber-400/30 bg-amber-400/10 text-amber-100',
    success: 'border-volt/30 bg-volt/10 text-volt-soft',
  }[kind];
  const icon: IconName = kind === 'error' ? 'alert' : kind === 'success' ? 'check' : kind === 'warn' ? 'clock' : 'info';
  return (
    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role={kind === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${s}`}>
      <Icon name={icon} className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </motion.div>
  );
}

export function Empty({ children, icon = 'inbox' }: { children: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-ink-600 py-10 text-center text-sm text-fg-dim">
      <Icon name={icon} className="h-6 w-6 text-fg-dim" />
      {children}
    </div>
  );
}

/* toasts */
type Toast = { id: number; kind: 'success' | 'error' | 'info'; text: string };
const toastListeners = new Set<(t: Toast) => void>();
let toastId = 0;
export const toast = (text: string, kind: Toast['kind'] = 'info') => toastListeners.forEach((l) => l({ id: ++toastId, kind, text }));

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const add = (t: Toast) => {
      setItems((x) => [...x, t]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 3200);
    };
    toastListeners.add(add);
    return () => { toastListeners.delete(add); };
  }, []);
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: -12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }}
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm shadow-2xl backdrop-blur ${
              t.kind === 'success' ? 'border-volt/30 bg-ink-800/95 text-volt-soft' : t.kind === 'error' ? 'border-red-500/30 bg-ink-800/95 text-red-200' : 'border-ink-600 bg-ink-800/95 text-fg'
            }`}>
            <Icon name={t.kind === 'success' ? 'check' : t.kind === 'error' ? 'alert' : 'info'} className="h-4 w-4" />
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ motion helpers */

export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** Counts up to `value`. Respects reduced-motion. */
export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    if (reduce) { setDisplay(value); prev.current = value; return; }
    const controls = animate(prev.current, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => setDisplay(Math.round(v)) });
    prev.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return <span className="tabular">{format(display)}</span>;
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }} transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-ink-600 bg-ink-850 p-5 sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fg-muted hover:bg-ink-700 hover:text-fg"><Icon name="x" className="h-5 w-5" /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ connectivity */

export function ConnectivityPill({ compact = false }: { compact?: boolean }) {
  const online = useOnline();
  const sim = isSimulatedOffline();
  return (
    <button
      onClick={() => {
        setSimulatedOffline(!sim);
        toast(!sim ? 'Simulated offline mode on' : 'Back online', 'info');
      }}
      title="Click to toggle simulated offline mode"
      aria-label={`Connectivity: ${online ? 'online' : 'offline'}. Toggle simulated offline mode`}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
        online ? 'border-volt/25 bg-volt/10 text-volt-soft hover:bg-volt/15' : 'border-amber-400/30 bg-amber-400/10 text-amber-200 hover:bg-amber-400/15'
      }`}
    >
      <span className="relative flex h-2 w-2">
        {!online && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${online ? 'bg-volt' : 'bg-amber-400'}`} />
      </span>
      {!compact && (online ? 'Online' : sim ? 'Offline · simulated' : 'Offline')}
    </button>
  );
}

/* ------------------------------------------------------------------ app shell */

const NAV: Record<Role, { label: string; to: string; icon: IconName }[]> = {
  customer: [
    { label: 'Home', to: '/c', icon: 'home' },
    { label: 'Pay', to: '/c/scan', icon: 'scan' },
    { label: 'Allowance', to: '/c/allowance', icon: 'shield' },
    { label: 'History', to: '/c/history', icon: 'list' },
    { label: 'Sync', to: '/c/sync', icon: 'sync' },
  ],
  merchant: [
    { label: 'Home', to: '/m', icon: 'home' },
    { label: 'Receive', to: '/m/receive', icon: 'qr' },
    { label: 'Scan', to: '/m/scan', icon: 'scan' },
    { label: 'History', to: '/m/history', icon: 'list' },
    { label: 'Sync', to: '/m/sync', icon: 'sync' },
  ],
};

export function Shell({
  role, session, title, back, children, actions,
}: { role: Role; session: Session; title?: string; back?: string; children: ReactNode; actions?: ReactNode }) {
  const nav = useNavigate();
  const items = NAV[role];
  const base = role === 'customer' ? '/c' : '/m';
  return (
    <div className="app-bg min-h-screen lg:flex">
      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-ink-700/70 bg-ink-900/60 px-4 py-6 backdrop-blur lg:flex">
        <Link to="/" className="px-2"><Logo /></Link>
        <div className="mt-8 rounded-2xl border border-ink-700 bg-ink-850 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-fg-dim">{role === 'customer' ? 'Customer wallet' : 'Merchant POS'}</div>
          <div className="mt-1 truncate text-sm font-semibold">{session.profile.name}</div>
          <div className="truncate font-mono text-[11px] text-fg-dim">{session.profile.id}</div>
        </div>
        <nav className="mt-6 flex flex-col gap-1" aria-label="Main">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === base}
              className={({ isActive }) => `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'text-fg' : 'text-fg-muted hover:bg-ink-800 hover:text-fg'}`}>
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId={`nav-${role}`} className="absolute inset-0 rounded-xl border border-ink-600 bg-ink-800" transition={{ type: 'spring', damping: 30, stiffness: 350 }} />}
                  <Icon name={i.icon} className={`relative h-[18px] w-[18px] ${isActive ? 'text-volt' : ''}`} />
                  <span className="relative">{i.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3 px-1">
          <ConnectivityPill />
          <p className="text-[11px] leading-relaxed text-fg-dim">Demo MVP · simulated issuer &amp; settlement</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-30 border-b border-ink-700/60 bg-ink-950/80 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4 sm:px-6">
            {back ? (
              <button onClick={() => nav(back)} aria-label="Back" className="-ml-1 rounded-xl p-2 text-fg-muted hover:bg-ink-800 hover:text-fg">
                <Icon name="arrowLeft" className="h-5 w-5" />
              </button>
            ) : (
              <Link to="/" className="lg:hidden"><Logo size={28} withText={false} /></Link>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold tracking-tight">{title ?? session.profile.name}</div>
              <div className="truncate text-[11px] text-fg-dim lg:hidden">{role === 'customer' ? 'Customer wallet' : 'Merchant POS'} · {session.profile.name}</div>
            </div>
            {actions}
            <div className="lg:hidden"><ConnectivityPill compact /></div>
          </div>
        </header>

        <motion.main key={title} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-5xl space-y-5 px-4 pb-28 pt-5 sm:px-6 lg:pb-12">
          {children}
        </motion.main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-ink-700/70 bg-ink-900/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Main">
        <div className="mx-auto flex max-w-md justify-around px-2 py-1.5">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === base}
              className={({ isActive }) => `flex min-w-14 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium transition ${isActive ? 'text-volt' : 'text-fg-dim hover:text-fg'}`}>
              <Icon name={i.icon} className="h-5 w-5" />
              {i.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

/* ------------------------------------------------------------------ primitives */

export function Card({ children, className = '', glass = false }: { children: ReactNode; className?: string; glass?: boolean }) {
  return (
    <section className={`rounded-[var(--radius-card)] p-5 shadow-[var(--shadow-card)] ${glass ? 'glass' : 'border border-ink-700 bg-ink-850/80'} ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold tracking-tight text-fg">{children}</h2>
      {action}
    </div>
  );
}

export function Btn({
  children, onClick, variant = 'primary', disabled, type = 'button', className = '', icon, size = 'md',
}: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'success' | 'ghost' | 'danger';
  disabled?: boolean; type?: 'button' | 'submit'; className?: string; icon?: IconName; size?: 'sm' | 'md';
}) {
  const styles = {
    primary: 'bg-volt text-ink-950 hover:bg-volt-soft shadow-[var(--shadow-volt)]',
    success: 'bg-volt text-ink-950 hover:bg-volt-soft shadow-[var(--shadow-volt)]',
    secondary: 'border border-ink-600 bg-ink-800 text-fg hover:border-ink-500 hover:bg-ink-700',
    ghost: 'text-fg-muted hover:bg-ink-800 hover:text-fg',
    danger: 'border border-red-500/30 bg-red-500/10 text-red-200 hover:bg-red-500/15',
  }[variant];
  const sz = size === 'sm' ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm';
  return (
    <motion.button whileTap={disabled ? undefined : { scale: 0.98 }} type={type} disabled={disabled} onClick={onClick}
      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none ${sz} ${styles} ${className}`}>
      {icon && <Icon name={icon} className="h-4 w-4" />}
      {children}
    </motion.button>
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  CREATED: { label: 'Created', cls: 'border-ink-500 bg-ink-700/60 text-fg-muted' },
  OFFLINE_VERIFIED: { label: 'Offline verified', cls: 'border-volt/30 bg-volt/10 text-volt-soft' },
  SYNC_PENDING: { label: 'Sync pending', cls: 'border-amber-400/30 bg-amber-400/10 text-amber-200' },
  AWAITING_MERCHANT: { label: 'Held · awaiting merchant', cls: 'border-amber-400/30 bg-amber-400/10 text-amber-200' },
  VOIDED: { label: 'Released · not paid', cls: 'border-ink-500 bg-ink-700/60 text-fg-muted' },
  PENDING: { label: 'Settlement pending', cls: 'border-amber-400/30 bg-amber-400/10 text-amber-200' },
  RECONCILED: { label: 'Reconciled', cls: 'border-aqua/30 bg-aqua/10 text-cyan-100' },
  SETTLED_SIMULATED: { label: 'Settled · simulated', cls: 'border-aqua/30 bg-aqua/10 text-cyan-100' },
  REJECTED: { label: 'Rejected', cls: 'border-red-500/30 bg-red-500/10 text-red-200' },
  DISPUTED: { label: 'Conflict detected', cls: 'border-red-500/30 bg-red-500/10 text-red-200' },
  HELD: { label: 'Held', cls: 'border-red-500/30 bg-red-500/10 text-red-200' },
  NONE: { label: 'Not settled', cls: 'border-ink-500 bg-ink-700/60 text-fg-muted' },
};
export const statusLabel = (s: string) => STATUS[s]?.label ?? s.replace(/_/g, ' ').toLowerCase();

export function Badge({ s }: { s: string }) {
  const st = STATUS[s] ?? STATUS.CREATED;
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${st.cls}`}>
      {st.label}
    </span>
  );
}

export function Stat({ label, value, tone = 'default', hint }: { label: string; value: ReactNode; tone?: 'default' | 'green' | 'amber' | 'red' | 'aqua'; hint?: string }) {
  const c = { default: 'text-fg', green: 'text-volt', amber: 'text-amber-300', red: 'text-red-300', aqua: 'text-aqua' }[tone];
  return (
    <div className="rounded-2xl border border-ink-700 bg-ink-900/70 p-4">
      <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-fg-dim">{label}</div>
      <div className={`tabular mt-1.5 text-xl font-semibold tracking-tight ${c}`}>{value}</div>
      {hint && <div className="mt-1 text-[11px] text-fg-dim">{hint}</div>}
    </div>
  );
}

export function ProgressBar({ value, max, tone = 'volt' }: { value: number; max: number; tone?: 'volt' | 'amber' }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div className={`h-full rounded-full ${tone === 'volt' ? 'bg-gradient-to-r from-volt-deep to-volt' : 'bg-amber-400'}`}
        initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { /* clipboard may be unavailable */ }
        setDone(true); toast('Copied to clipboard', 'success');
        setTimeout(() => setDone(false), 1400);
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs font-medium text-fg-muted transition hover:border-ink-500 hover:text-fg ${className}`}>
      <Icon name={done ? 'check' : 'copy'} className="h-3.5 w-3.5" />
      {done ? 'Copied' : label}
    </button>
  );
}

export function QR({ value, size = 280 }: { value: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    QRCode.toDataURL(value, { errorCorrectionLevel: 'L', margin: 1, width: size * 2, color: { dark: '#04070e', light: '#ffffff' } })
      .then(setUrl)
      .catch(() => setUrl(''));
  }, [value, size]);
  return url ? (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="relative mx-auto w-fit">
      <div className="absolute -inset-3 rounded-[1.6rem] bg-gradient-to-br from-volt/30 via-transparent to-aqua/25 blur-xl" aria-hidden />
      <img src={url} width={size} height={size} alt="Payment QR code" className="relative rounded-2xl bg-white p-3" style={{ maxWidth: '100%', height: 'auto' }} />
    </motion.div>
  ) : (
    <Skeleton className="mx-auto h-64 w-64" />
  );
}

export function CopyBox({ text, label = 'Copy code' }: { text: string; label?: string }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-ink-700 bg-ink-900/60 px-4 py-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-fg">{label}</div>
          <div className="text-[11px] text-fg-dim">For testing two roles on one device</div>
        </div>
        <CopyButton text={text} />
      </div>
      <details className="text-xs text-fg-dim">
        <summary className="cursor-pointer select-none px-1 hover:text-fg-muted">Show raw payload ({text.length} chars)</summary>
        <textarea readOnly value={text} aria-label="Raw payload" className="field mt-2 h-28 font-mono text-[10px]" onFocus={(e) => e.target.select()} />
      </details>
    </div>
  );
}

/** Camera scanner with image-upload and paste fallbacks (camera needs HTTPS or localhost). */
// html5-qrcode calls video.play() without handling its promise; leaving the page while the camera is still starting
// rejects it with a benign AbortError. Swallow only that specific rejection.
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (r?.name === 'AbortError' && /play\(\) request was interrupted/.test(String(r?.message))) e.preventDefault();
  });
}

export function Scanner({ onResult, hint }: { onResult: (text: string) => void; hint?: string }) {
  const [mode, setMode] = useState<'camera' | 'paste'>('camera');
  const [err, setErr] = useState('');
  const [paste, setPaste] = useState('');
  const [live, setLive] = useState(false);
  const ref = useRef<Html5Qrcode | null>(null);
  const done = useRef(false);
  const id = 'qr-reader';

  useEffect(() => {
    if (mode !== 'camera') return;
    done.current = false;
    setLive(false);
    const q = new Html5Qrcode(id, false);
    ref.current = q;
    let cancelled = false;
    const started = q.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (text) => {
      if (done.current) return;
      done.current = true;
      navigator.vibrate?.(40);
      q.stop().catch(() => {}).finally(() => onResult(text));
    }, () => {})
      .then(() => { if (!cancelled) setLive(true); })
      .catch((e) => { if (!cancelled) setErr(String(e?.message || e) + ' — use image upload or paste instead.'); });
    return () => {
      cancelled = true;
      // Stop only after start() settles; stopping mid-start removes the <video> while play() is pending.
      started.finally(() => { if (q.isScanning) q.stop().catch(() => {}); });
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
    <div className="space-y-4">
      <div className="relative grid grid-cols-2 rounded-xl border border-ink-700 bg-ink-900 p-1 text-sm font-medium" role="tablist">
        {(['camera', 'paste'] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setErr(''); setMode(m); }}
            className={`relative z-10 flex items-center justify-center gap-2 rounded-lg py-2 transition ${mode === m ? 'text-ink-950' : 'text-fg-muted hover:text-fg'}`}>
            {mode === m && <motion.span layoutId="scan-tab" className="absolute inset-0 -z-10 rounded-lg bg-volt" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
            <Icon name={m === 'camera' ? 'camera' : 'clipboard'} className="h-4 w-4" />
            {m === 'camera' ? 'Camera / Image' : 'Paste code'}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs leading-relaxed text-fg-muted">{hint}</p>}
      {/* Camera view stays mounted (hidden) in paste mode: removing the <video> while play() is pending throws AbortError */}
      <div className={mode === 'camera' ? 'space-y-4' : 'hidden'}>
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-2xl border border-ink-700 bg-ink-950">
            <div id={id} className="absolute inset-0" />
            {/* Animated frame overlay */}
            <div className="pointer-events-none absolute inset-0">
              {['left-5 top-5 border-l-2 border-t-2 rounded-tl-xl', 'right-5 top-5 border-r-2 border-t-2 rounded-tr-xl', 'left-5 bottom-5 border-l-2 border-b-2 rounded-bl-xl', 'right-5 bottom-5 border-r-2 border-b-2 rounded-br-xl'].map((c) => (
                <span key={c} className={`absolute h-10 w-10 border-volt ${c}`} />
              ))}
              {live && <span className="scan-line absolute inset-x-8 h-0.5 rounded-full bg-gradient-to-r from-transparent via-volt to-transparent shadow-[0_0_12px_2px_rgb(198_244_50/0.5)]" />}
              {!live && !err && <div className="absolute inset-0 flex items-center justify-center text-xs text-fg-dim">Starting camera…</div>}
            </div>
          </div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-ink-600 bg-ink-900/60 px-4 py-3 text-sm font-medium text-fg-muted transition hover:border-ink-500 hover:text-fg">
            <Icon name="upload" className="h-4 w-4" /> Upload QR screenshot
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
      </div>
      {mode === 'paste' && (
        <>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='Paste the QR payload ({"t":"OP…)' aria-label="QR payload"
            className="field h-40 font-mono text-xs" />
          <Btn disabled={!paste.trim()} onClick={() => onResult(paste)} icon="arrowRight">Use this code</Btn>
        </>
      )}
      {err && <Alert kind="warn">{err}</Alert>}
    </div>
  );
}

/** Small key/value row used in details panels. */
export function KV({ k, v, mono = true }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-xs">
      <span className="shrink-0 text-fg-dim">{k}</span>
      <span className={`min-w-0 break-all text-right text-fg-muted ${mono ? 'font-mono' : ''}`}>{v}</span>
    </div>
  );
}
