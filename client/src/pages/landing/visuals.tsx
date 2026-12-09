/** Landing-page illustrations. Pure SVG/CSS + Framer Motion; decorative content is aria-hidden. */
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Icon, type IconName } from '../../components/icons';

/* ------------------------------------------------------------------ shared */

/** Deterministic pseudo-QR pattern (decorative — not a scannable code). */
export function FauxQR({ size = 96, seed = 7, className = '' }: { size?: number; seed?: number; className?: string }) {
  const n = 21;
  const cells: boolean[] = [];
  let x = seed * 9301 + 49297;
  for (let i = 0; i < n * n; i++) { x = (x * 9301 + 49297) % 233280; cells.push(x / 233280 > 0.52); }
  const finder = (r: number, c: number) => {
    const inF = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      if (inF(r0, c0)) { const rr = r - r0, cc = c - c0; return rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4) ? 1 : 0; }
    }
    return -1;
  };
  return (
    <svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`} className={`rounded-lg bg-white ${className}`} aria-hidden>
      {Array.from({ length: n * n }).map((_, i) => {
        const r = Math.floor(i / n), c = i % n, f = finder(r, c);
        return (f === 1 || (f === -1 && cells[i])) ? <rect key={i} x={c} y={r} width="1.02" height="1.02" fill="#04070e" /> : null;
      })}
    </svg>
  );
}

function Chip({ icon, children, tone = 'muted' }: { icon?: IconName; children: ReactNode; tone?: 'muted' | 'volt' | 'amber' | 'aqua' }) {
  const t = { muted: 'border-ink-600 bg-ink-850/90 text-fg-muted', volt: 'border-volt/30 bg-volt/10 text-volt-soft', amber: 'border-amber-400/30 bg-amber-400/10 text-amber-200', aqua: 'border-aqua/30 bg-aqua/10 text-cyan-100' }[tone];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur ${t}`}>{icon && <Icon name={icon} className="h-3.5 w-3.5" />}{children}</span>;
}

/* ------------------------------------------------------------------ hero */

const HERO_STEPS = ['Signed on the customer’s device', 'Verified locally by the merchant', 'Recorded offline on both devices', 'Reconciled when either reconnects'];

/** Two devices, no network between them, and the signed token relaying across the gap. */
export function HeroRelay() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setI((v) => (v + 1) % HERO_STEPS.length), 2600);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[540px]">
      <span className="sr-only">Illustration: a customer phone and a merchant terminal exchange a signed payment with no internet connection; it reconciles later.</span>
      <div aria-hidden className="absolute inset-0">
        {/* orbit rings */}
        {[92, 72, 52].map((p, k) => (
          <motion.div key={p} className="absolute left-1/2 top-1/2 rounded-full border border-dashed border-ink-600/60"
            style={{ width: `${p}%`, height: `${p}%`, x: '-50%', y: '-50%' }}
            animate={reduce ? undefined : { rotate: k % 2 ? -360 : 360 }} transition={{ duration: 90 + k * 30, repeat: Infinity, ease: 'linear' }} />
        ))}
        <div className="absolute left-1/2 top-1/2 h-[58%] w-[58%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(198_244_50/0.14),transparent_65%)]" />

        {/* network status */}
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="absolute left-1/2 top-[6%] -translate-x-1/2">
          <Chip icon="wifiOff" tone="amber">No connectivity on either device</Chip>
        </motion.div>

        {/* customer device */}
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6 }}
          className="absolute left-[3%] top-[26%] w-[35%] rounded-[1.6rem] border border-ink-600 bg-ink-850/95 p-2.5 shadow-2xl">
          <div className="rounded-[1.2rem] bg-ink-900 p-3.5">
            <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.16em] text-fg-dim"><span>Customer</span><Icon name="wifiOff" className="h-3 w-3 text-amber-300" /></div>
            <div className="mt-2 text-[10px] text-fg-muted">Pay Demo Restaurant</div>
            <div className="font-display tabular text-xl font-semibold">PKR 1,000</div>
            <div className="mt-2.5 flex justify-center"><FauxQR size={86} seed={3} /></div>
            <div className="mt-2.5 flex items-center gap-1 text-[9px] font-medium text-volt"><Icon name="key" className="h-3 w-3" />ECDSA signed on device</div>
          </div>
        </motion.div>

        {/* merchant device */}
        <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, delay: 0.15 }}
          className="absolute right-[3%] top-[32%] w-[35%] rounded-[1.6rem] border border-ink-600 bg-ink-850/95 p-2.5 shadow-2xl">
          <div className="rounded-[1.2rem] bg-gradient-to-b from-volt/20 to-ink-900 p-3.5 text-center">
            <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.16em] text-fg-dim"><span>Merchant</span><Icon name="wifiOff" className="h-3 w-3 text-amber-300" /></div>
            <motion.span key={i >= 1 ? 'ok' : 'wait'} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 14 }}
              className={`mx-auto mt-3 flex h-10 w-10 items-center justify-center rounded-full ${i >= 1 ? 'bg-volt text-ink-950 shadow-[0_0_24px_rgb(198_244_50/0.55)]' : 'border border-ink-500 text-fg-dim'}`}>
              <Icon name={i >= 1 ? 'check' : 'clock'} className="h-5 w-5" />
            </motion.span>
            <div className="mt-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-volt-soft">{i >= 1 ? 'Payment received' : 'Waiting'}</div>
            <div className="font-display tabular text-xl font-semibold">PKR 1,000</div>
            <div className="mt-2 space-y-1">
              <div className="rounded-md border border-volt/30 bg-volt/10 px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-volt-soft">Offline verified</div>
              <div className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide ${i === 3 ? 'border-aqua/30 bg-aqua/10 text-cyan-100' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>{i === 3 ? 'Reconciled' : 'Settlement pending'}</div>
            </div>
          </div>
        </motion.div>

        {/* relay link + token */}
        <svg className="absolute left-[38%] top-[47%] h-[6%] w-[24%] overflow-visible" viewBox="0 0 100 40" preserveAspectRatio="none">
          <path d="M0 20 H38 M62 20 H100" stroke="url(#relayGrad)" strokeWidth="1.6" strokeDasharray="4 4" fill="none" vectorEffect="non-scaling-stroke" />
          <defs><linearGradient id="relayGrad"><stop stopColor="#c6f432" /><stop offset="1" stopColor="#38d6f0" /></linearGradient></defs>
        </svg>
        <motion.div className="absolute top-[47%] h-[6%] w-5" style={{ left: '39%' }}
          animate={reduce ? { left: '49%' } : { left: ['39%', '59%', '59%'], opacity: [0, 1, 1, 0] }} transition={{ duration: 2.6, repeat: Infinity, times: [0, 0.6, 1], ease: [0.65, 0, 0.35, 1] }}>
          <span className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 rotate-45 rounded-[3px] bg-volt shadow-[0_0_18px_rgb(198_244_50/0.8)]" />
        </motion.div>

        {/* lifecycle caption */}
        <div className="absolute inset-x-0 bottom-[8%] flex justify-center">
          <div className="flex min-w-[280px] items-center gap-3 rounded-2xl border border-ink-600 bg-ink-850/95 px-4 py-3 shadow-xl backdrop-blur">
            <div className="flex gap-1">{HERO_STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-6 bg-volt' : 'w-1.5 bg-ink-600'}`} />)}</div>
            <AnimatePresence mode="wait">
              <motion.span key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }} className="text-xs font-medium text-fg">{HERO_STEPS[i]}</motion.span>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ interactive flow demo */

interface Step { key: string; title: string; text: string; online: boolean; link: 'none' | 'qr-m2c' | 'qr-c2m' | 'cloud'; }
export const FLOW: Step[] = [
  { key: 'customer', title: 'Customer device', text: 'While online, the customer reserves an offline allowance. The issuer signs it and binds it to a key that never leaves the phone.', online: true, link: 'none' },
  { key: 'merchant', title: 'Merchant device', text: 'The merchant shows a permanent store QR (or a one-off request). It carries the merchant identity — no network needed.', online: false, link: 'qr-m2c' },
  { key: 'auth', title: 'Payment authorization', text: 'The customer confirms the amount with a device PIN. The wallet signs the payment with ECDSA P-256 and displays it as a QR.', online: false, link: 'none' },
  { key: 'verify', title: 'Local verification', text: 'The merchant scans it. Signatures, merchant ID, expiry, allowance limit and duplicates are checked on the device in milliseconds.', online: false, link: 'qr-c2m' },
  { key: 'record', title: 'Temporary offline record', text: 'Both devices store the signed record. The merchant sees “Offline verified · Settlement pending” — not a bank confirmation.', online: false, link: 'none' },
  { key: 'reconnect', title: 'Reconnection', text: 'When either device is back online, signed records upload automatically. Uploads are idempotent — duplicates are ignored.', online: true, link: 'cloud' },
  { key: 'reconcile', title: 'Reconciliation', text: 'The backend re-verifies every signature and checks aggregate spend against the allowance, then settles (simulated in this demo).', online: true, link: 'cloud' },
];

function Phone({ label, children, glow }: { label: string; children: ReactNode; glow?: boolean }) {
  return (
    <div className={`relative w-full max-w-[200px] rounded-[1.8rem] border bg-ink-850 p-2 shadow-2xl transition-colors ${glow ? 'border-volt/40' : 'border-ink-600'}`}>
      <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-ink-600" />
      <div className="relative h-[250px] overflow-hidden rounded-[1.3rem] bg-ink-900 p-3">
        <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-fg-dim">{label}</div>
        {children}
      </div>
    </div>
  );
}

const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.25 } };

function CustomerScreen({ k }: { k: string }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div key={k} {...fade} className="mt-2">
        {k === 'customer' && (<>
          <div className="text-[10px] text-fg-muted">Offline allowance</div>
          <div className="font-display tabular text-2xl font-semibold text-volt">PKR 2,000</div>
          <div className="mt-2 h-1.5 rounded-full bg-ink-700"><div className="h-full w-full rounded-full bg-gradient-to-r from-volt to-aqua" /></div>
          <div className="mt-3 rounded-lg border border-volt/25 bg-volt/10 p-2 text-[9.5px] leading-snug text-volt-soft"><b>Issuer signed</b> · bound to this device&apos;s key</div>
          <div className="mt-2 text-[9.5px] text-fg-dim">Wallet balance PKR 8,000</div>
        </>)}
        {k === 'merchant' && (<>
          <div className="relative mx-auto mt-3 flex h-32 w-32 items-center justify-center rounded-xl border border-ink-600 bg-ink-950">
            {['left-2 top-2 border-l-2 border-t-2', 'right-2 top-2 border-r-2 border-t-2', 'left-2 bottom-2 border-l-2 border-b-2', 'right-2 bottom-2 border-r-2 border-b-2'].map((c) => <span key={c} className={`absolute h-5 w-5 border-volt ${c}`} />)}
            <motion.span className="absolute inset-x-4 h-0.5 bg-volt shadow-[0_0_10px_#c6f432]" animate={{ top: ['15%', '85%', '15%'] }} transition={{ duration: 2.2, repeat: Infinity }} />
            <FauxQR size={70} seed={11} className="opacity-80" />
          </div>
          <div className="mt-3 text-center text-[10px] text-fg-muted">Scanning store QR…</div>
        </>)}
        {k === 'auth' && (<>
          <div className="text-[10px] text-fg-muted">Pay Demo Restaurant</div>
          <div className="font-display tabular text-2xl font-semibold">PKR 1,000</div>
          <div className="mt-4 text-center text-[9.5px] text-fg-dim">Enter payment PIN</div>
          <div className="mt-2 flex justify-center gap-2.5">{[0, 1, 2, 3].map((d) => <motion.span key={d} initial={{ scale: 0.4, opacity: 0.3 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15 + d * 0.18 }} className="h-3 w-3 rounded-full bg-volt" />)}</div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="mt-4 flex items-center justify-center gap-1 text-[9.5px] font-medium text-volt"><Icon name="key" className="h-3 w-3" />Signed with device key</motion.div>
        </>)}
        {k === 'verify' && (<>
          <div className="text-[10px] text-fg-muted">Show to merchant</div>
          <div className="mt-2 flex justify-center"><FauxQR size={120} seed={5} /></div>
          <div className="mt-2 text-center text-[9.5px] text-fg-dim">Expires in 15 min</div>
        </>)}
        {k === 'record' && (<>
          <div className="text-[10px] text-fg-muted">Demo Restaurant</div>
          <div className="font-display tabular text-2xl font-semibold">−PKR 1,000</div>
          <div className="mt-3 inline-flex rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200">Sync pending</div>
          <div className="mt-3 text-[9.5px] leading-snug text-fg-dim">Stored on this device. Remaining offline allowance PKR 1,000.</div>
        </>)}
        {(k === 'reconnect' || k === 'reconcile') && (<>
          <div className="text-[10px] text-fg-muted">Demo Restaurant</div>
          <div className="font-display tabular text-2xl font-semibold">−PKR 1,000</div>
          <div className={`mt-3 inline-flex rounded-md border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${k === 'reconcile' ? 'border-aqua/30 bg-aqua/10 text-cyan-100' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>{k === 'reconcile' ? 'Reconciled' : 'Uploading…'}</div>
          <div className="mt-3 text-[9.5px] leading-snug text-fg-dim">{k === 'reconcile' ? 'Backend confirmed. Proof available in TrustLens.' : 'Signed record sent to the backend.'}</div>
        </>)}
      </motion.div>
    </AnimatePresence>
  );
}

function MerchantScreen({ k }: { k: string }) {
  const checks = ['Issuer signature', 'Customer signature', 'Addressed to this merchant', 'Not expired', 'Within allowance', 'Not a duplicate'];
  return (
    <AnimatePresence mode="wait">
      <motion.div key={k} {...fade} className="mt-2">
        {k === 'customer' && (<>
          <div className="text-[10px] text-fg-muted">Demo Restaurant</div>
          <div className="mt-3 rounded-lg border border-ink-600 bg-ink-850 p-2 text-[9.5px] text-fg-muted"><Icon name="shieldCheck" className="mr-1 inline h-3 w-3 text-volt" />Issuer key cached for offline checks</div>
          <div className="mt-2 rounded-lg border border-ink-600 bg-ink-850 p-2 text-[9.5px] text-fg-muted"><Icon name="qr" className="mr-1 inline h-3 w-3 text-volt" />Store QR ready</div>
        </>)}
        {k === 'merchant' && (<>
          <div className="text-center text-[10px] text-fg-muted">Scan to pay · Demo Restaurant</div>
          <div className="mt-2 flex justify-center"><FauxQR size={130} seed={11} /></div>
          <div className="mt-2 text-center text-[9.5px] text-fg-dim">Permanent store QR</div>
        </>)}
        {k === 'auth' && (<div className="mt-12 text-center"><motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.6, repeat: Infinity }} className="mx-auto block h-2 w-2 rounded-full bg-fg-dim" /><div className="mt-3 text-[10px] text-fg-muted">Waiting for customer…</div></div>)}
        {k === 'verify' && (
          <ul className="mt-2 space-y-1.5">
            {checks.map((c, j) => (
              <motion.li key={c} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + j * 0.16 }} className="flex items-center gap-1.5 text-[9.5px] text-fg">
                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-volt text-ink-950"><Icon name="check" className="h-2.5 w-2.5" /></span>{c}
              </motion.li>
            ))}
            <motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }} className="pt-1 text-[9px] text-fg-dim">0 network requests · ~10 ms</motion.li>
          </ul>
        )}
        {(k === 'record' || k === 'reconnect' || k === 'reconcile') && (
          <div className="mt-2 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-volt text-ink-950 shadow-[0_0_24px_rgb(198_244_50/0.5)]"><Icon name="check" className="h-5 w-5" /></span>
            <div className="mt-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-volt-soft">Payment received</div>
            <div className="font-display tabular text-xl font-semibold">+PKR 1,000</div>
            <div className="mt-2 space-y-1">
              <div className="rounded-md border border-volt/30 bg-volt/10 px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide text-volt-soft">Offline verified</div>
              <div className={`rounded-md border px-1.5 py-0.5 text-[8.5px] font-semibold uppercase tracking-wide ${k === 'reconcile' ? 'border-aqua/30 bg-aqua/10 text-cyan-100' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
                {k === 'reconcile' ? 'Settled · simulated' : k === 'reconnect' ? 'Uploading…' : 'Settlement pending'}
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

/** Seven-step interactive explainer. Auto-advances until the visitor interacts. */
export function FlowDemo() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(!reduce);
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => setI((v) => (v + 1) % FLOW.length), 3800);
    return () => clearTimeout(t);
  }, [i, auto]);
  const s = FLOW[i];
  const pick = (k: number) => { setAuto(false); setI(k); };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10">
      <ol className="space-y-1.5" aria-label="Offline payment steps">
        {FLOW.map((f, k) => (
          <li key={f.key}>
            <button onClick={() => pick(k)} aria-current={k === i ? 'step' : undefined}
              className={`group relative w-full overflow-hidden rounded-2xl border px-4 py-3 text-left transition ${k === i ? 'border-volt/40 bg-volt/[0.07]' : 'border-transparent hover:border-ink-600 hover:bg-ink-850/70'}`}>
              <div className="flex items-center gap-3">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-semibold ${k < i ? 'bg-volt/15 text-volt' : k === i ? 'bg-volt text-ink-950' : 'border border-ink-600 text-fg-dim'}`}>{k < i ? <Icon name="check" className="h-3.5 w-3.5" /> : k + 1}</span>
                <span className={`text-sm font-semibold ${k === i ? 'text-fg' : 'text-fg-muted group-hover:text-fg'}`}>{f.title}</span>
                <span className={`ml-auto text-[10px] font-semibold uppercase tracking-wider ${f.online ? 'text-aqua' : 'text-amber-300'}`}>{f.online ? 'online' : 'offline'}</span>
              </div>
              <AnimatePresence initial={false}>
                {k === i && (
                  <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden pl-10 text-[13px] leading-relaxed text-fg-muted">
                    <span className="block pt-1.5">{f.text}</span>
                  </motion.p>
                )}
              </AnimatePresence>
              {k === i && auto && <motion.span key={`p${i}`} className="absolute bottom-0 left-0 h-0.5 bg-volt/70" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 3.8, ease: 'linear' }} />}
            </button>
          </li>
        ))}
        <li className="flex items-center gap-3 px-4 pt-2 text-xs text-fg-dim">
          <button onClick={() => setAuto((a) => !a)} className="rounded-lg border border-ink-600 px-2.5 py-1 font-medium text-fg-muted hover:text-fg">{auto ? 'Pause' : 'Play'}</button>
          Step {i + 1} of {FLOW.length}
        </li>
      </ol>

      <div className="relative overflow-hidden rounded-[1.75rem] border border-ink-700 bg-ink-900/70 p-5 sm:p-7" aria-live="polite">
        <div className="grid-lines pointer-events-none absolute inset-0 opacity-60" aria-hidden />
        <div className="relative flex items-center justify-between">
          <Chip icon={s.online ? 'wifi' : 'wifiOff'} tone={s.online ? 'aqua' : 'amber'}>{s.online ? 'Online' : 'No internet'}</Chip>
          <AnimatePresence>{s.link === 'cloud' && (
            <motion.div {...fade}><Chip icon="server" tone={s.key === 'reconcile' ? 'volt' : 'muted'}>{s.key === 'reconcile' ? 'Backend: re-verified · reconciled' : 'Backend: receiving records'}</Chip></motion.div>
          )}</AnimatePresence>
        </div>
        <div className="relative mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <div className="flex justify-end"><Phone label="Customer" glow={['customer', 'auth'].includes(s.key)}><CustomerScreen k={s.key} /></Phone></div>
          <div className="flex w-10 flex-col items-center gap-2 sm:w-16" aria-hidden>
            {s.link === 'qr-m2c' && <><Icon name="qr" className="h-5 w-5 text-volt" /><motion.span className="text-volt" animate={{ x: [6, -6] }} transition={{ duration: 0.9, repeat: Infinity, repeatType: 'reverse' }}>←</motion.span></>}
            {s.link === 'qr-c2m' && <><Icon name="qr" className="h-5 w-5 text-volt" /><motion.span className="text-volt" animate={{ x: [-6, 6] }} transition={{ duration: 0.9, repeat: Infinity, repeatType: 'reverse' }}>→</motion.span></>}
            {s.link === 'cloud' && <motion.span animate={{ y: [4, -4] }} transition={{ duration: 0.9, repeat: Infinity, repeatType: 'reverse' }}><Icon name="arrowUpRight" className="h-5 w-5 -rotate-45 text-aqua" /></motion.span>}
            {s.link === 'none' && <span className="h-px w-8 border-t border-dashed border-ink-500" />}
          </div>
          <div><Phone label="Merchant" glow={['merchant', 'verify', 'record'].includes(s.key)}><MerchantScreen k={s.key} /></Phone></div>
        </div>
        <p className="relative mt-6 text-center text-[11px] text-fg-dim">Offline verification is immediate. Settlement is deferred — never shown as instant bank settlement.</p>
      </div>
    </div>
  );
}
