import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Logo, Mark } from '../../components/brand';
import { Icon, type IconName } from '../../components/icons';
import { ServerSetting } from '../Common';
import { getApiBase } from '../../lib/net';
import { FauxQR, FlowDemo, HeroRelay } from './visuals';

const REPO = 'https://github.com/ali-nasir7/ofpay_hackathon';

/* ------------------------------------------------------------------ primitives */

/** Scroll-triggered reveal (once). Reduced motion is handled globally by MotionConfig. */
function InView({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return <div className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[0.22em] text-volt"><span className="h-px w-6 bg-volt/60" />{children}</div>;
}

function Head({ kicker, title, sub, center }: { kicker: string; title: ReactNode; sub?: ReactNode; center?: boolean }) {
  return (
    <InView className={center ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl'}>
      <Kicker>{kicker}</Kicker>
      <h2 className="mt-4 text-[2rem] font-semibold leading-[1.08] sm:text-5xl">{title}</h2>
      {sub && <p className="mt-5 text-base leading-relaxed text-fg-muted sm:text-lg">{sub}</p>}
    </InView>
  );
}

type Status = 'live' | 'partial' | 'roadmap';
const STATUS: Record<Status, [string, string]> = {
  live: ['Live in demo', 'border-volt/30 bg-volt/10 text-volt-soft'],
  partial: ['Partial', 'border-aqua/30 bg-aqua/10 text-cyan-100'],
  roadmap: ['Roadmap', 'border-ink-500 bg-ink-800 text-fg-muted'],
};
function StatusTag({ s }: { s: Status }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${STATUS[s][1]}`}>{STATUS[s][0]}</span>;
}

const section = 'mx-auto max-w-6xl scroll-mt-24 px-5 sm:px-6';

/* ------------------------------------------------------------------ nav */

const NAV: [string, string][] = [['Product', '#product'], ['How it works', '#how'], ['Technology', '#technology'], ['Security', '#security'], ['For Institutions', '#institutions'], ['About', '#about']];

function Nav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`sticky top-0 z-40 transition-colors ${scrolled || open ? 'border-b border-ink-700/60 bg-ink-950/85 backdrop-blur-xl' : 'border-b border-transparent'}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-6">
        <a href="#top" aria-label="OfflinePay home"><Logo animated /></a>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
          {NAV.map(([l, h]) => <a key={h} href={h} className="rounded-lg px-3 py-2 text-[13px] font-medium text-fg-muted transition hover:bg-ink-800/70 hover:text-fg">{l}</a>)}
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/c" className="hidden rounded-xl px-3 py-2 text-[13px] font-medium text-fg-muted hover:text-fg sm:block">Live demo</Link>
          <a href="#contact" className="hidden rounded-xl bg-fg px-4 py-2 text-[13px] font-semibold text-ink-950 transition hover:bg-white sm:block">Get in touch</a>
          <button onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} className="rounded-xl p-2 text-fg-muted hover:bg-ink-800 hover:text-fg lg:hidden">
            <Icon name={open ? 'x' : 'menu'} />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden lg:hidden" aria-label="Sections">
            <div className="mx-auto grid max-w-6xl gap-1 px-5 pb-5">
              {[...NAV, ['Contact', '#contact'] as [string, string]].map(([l, h]) => (
                <a key={h} href={h} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-sm font-medium text-fg-muted hover:bg-ink-800 hover:text-fg">{l}</a>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link to="/c" className="rounded-xl border border-ink-600 px-4 py-3 text-center text-sm font-semibold">Live demo</Link>
                <a href="#contact" onClick={() => setOpen(false)} className="rounded-xl bg-fg px-4 py-3 text-center text-sm font-semibold text-ink-950">Get in touch</a>
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

/* ------------------------------------------------------------------ hero */

function Hero() {
  return (
    <section id="top" className="relative overflow-hidden">
      <div className="grid-lines pointer-events-none absolute inset-0" aria-hidden />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(56_214_240/0.10),transparent)]" aria-hidden />
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-24 lg:pt-20">
        <div>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2 rounded-full border border-ink-600 bg-ink-850/80 py-1 pl-1 pr-3 text-xs text-fg-muted">
            <span className="rounded-full bg-volt px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-950">Prototype</span>
            Offline payment infrastructure
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.05 }}
            className="mt-6 text-[2.6rem] font-semibold leading-[1.02] sm:text-6xl lg:text-[4.4rem]">
            Payments don’t stop when the <span className="relative whitespace-nowrap"><span className="bg-gradient-to-r from-volt via-volt-soft to-aqua bg-clip-text text-transparent">internet does.</span></span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.12 }}
            className="mt-6 max-w-xl text-lg leading-relaxed text-fg-muted">
            Offline payment infrastructure designed to keep digital transactions moving, even when connectivity disappears — authorized on the customer&apos;s device,
            verified on the merchant&apos;s, reconciled when either reconnects.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.18 }} className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a href="#demo" className="group inline-flex items-center justify-center gap-2 rounded-xl bg-volt px-6 py-3.5 text-sm font-semibold text-ink-950 shadow-[var(--shadow-volt)] transition hover:bg-volt-soft">
              Try the live demo <Icon name="arrowRight" className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </a>
            <a href="#technology" className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-600 bg-ink-850/70 px-6 py-3.5 text-sm font-semibold transition hover:border-ink-500 hover:bg-ink-800">
              Explore the technology
            </a>
          </motion.div>
          <motion.dl initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-ink-700/70 pt-6">
            {[['0', 'network calls to verify a payment'], ['P-256', 'ECDSA signatures on device'], ['1', 'allowance caps offline exposure']].map(([v, l]) => (
              <div key={l}><dt className="font-display text-2xl font-semibold text-fg">{v}</dt><dd className="mt-1 text-xs leading-snug text-fg-dim">{l}</dd></div>
            ))}
          </motion.dl>
        </div>
        <HeroRelay />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ problem */

function Problem() {
  return (
    <section id="problem" className={`${section} py-20 sm:py-28`}>
      <Head kicker="The connectivity problem" title={<>Online-only payments fail exactly where they&apos;re needed.</>}
        sub="Network outages, congested towers, basements, rural markets and transit: when the link drops, card terminals and wallets stall. The sale is lost — or it falls back to cash." />
      <div className="mt-12 grid gap-5 lg:grid-cols-2">
        <InView>
          <div className="h-full rounded-[1.6rem] border border-ink-700 bg-ink-900/60 p-6 sm:p-8">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold text-fg-muted">Today · online-only</span><span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-red-200">Fails</span></div>
            <div className="mt-6 rounded-2xl border border-ink-700 bg-ink-950 p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink-800"><motion.span animate={{ rotate: 360 }} transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }} className="block h-5 w-5 rounded-full border-2 border-ink-500 border-t-fg-muted" /></span>
                <div><div className="text-sm font-medium">Connecting to payment network…</div><div className="text-xs text-fg-dim">Attempt 3 of 3</div></div>
              </div>
              <div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">Transaction failed · no connectivity</div>
            </div>
            <ul className="mt-6 space-y-2.5 text-sm text-fg-muted">
              {['Every authorization needs a live round-trip', 'Customer leaves or pays cash', 'Merchant loses revenue and data'].map((t) => <li key={t} className="flex gap-2.5"><Icon name="x" className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />{t}</li>)}
            </ul>
          </div>
        </InView>
        <InView delay={0.08}>
          <div className="relative h-full overflow-hidden rounded-[1.6rem] border border-volt/25 bg-gradient-to-b from-volt/[0.07] to-ink-900/60 p-6 sm:p-8">
            <div className="flex items-center justify-between"><span className="text-sm font-semibold text-fg">With OfflinePay</span><StatusTag s="live" /></div>
            <div className="mt-6 rounded-2xl border border-ink-700 bg-ink-950 p-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-volt text-ink-950"><Icon name="check" className="h-5 w-5" /></span>
                <div><div className="text-sm font-medium">Payment received · PKR 1,000</div><div className="text-xs text-fg-dim">Verified on device in milliseconds</div></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <span className="rounded-md border border-volt/30 bg-volt/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-volt-soft">Offline verified</span>
                <span className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">Settlement pending</span>
              </div>
            </div>
            <ul className="mt-6 space-y-2.5 text-sm text-fg-muted">
              {['Customer authorizes with a pre-reserved, issuer-signed allowance', 'Merchant verifies cryptographically, with no network', 'Records reconcile automatically on reconnection'].map((t) => <li key={t} className="flex gap-2.5"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-volt" />{t}</li>)}
            </ul>
          </div>
        </InView>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ architecture */

function ArchNode({ icon, title, sub, tone = 'muted' }: { icon: IconName; title: string; sub: string; tone?: 'muted' | 'volt' | 'aqua' }) {
  const t = { muted: 'border-ink-600 bg-ink-850', volt: 'border-volt/30 bg-volt/[0.06]', aqua: 'border-aqua/30 bg-aqua/[0.06]' }[tone];
  return (
    <div className={`rounded-2xl border p-4 ${t}`}>
      <div className="flex items-center gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-800 text-fg"><Icon name={icon} className="h-4 w-4" /></span><span className="text-sm font-semibold">{title}</span></div>
      <p className="mt-2 text-xs leading-relaxed text-fg-muted">{sub}</p>
    </div>
  );
}

function HowItWorks() {
  const phases: { n: string; t: string; net: string; tone: 'aqua' | 'volt'; nodes: [IconName, string, string][] }[] = [
    { n: '01', t: 'Provision', net: 'Online', tone: 'aqua', nodes: [['bank', 'Issuer', 'Reserves funds and signs an allowance credential bound to the device key.'], ['phone', 'Customer wallet', 'Generates a non-extractable key pair; stores the signed allowance.'], ['store', 'Merchant POS', 'Caches the issuer public key for offline checks.']] },
    { n: '02', t: 'Transact', net: 'Offline', tone: 'volt', nodes: [['qr', 'Store QR', 'Merchant identity travels to the customer by QR.'], ['key', 'Authorize', 'Customer signs amount, merchant, nonce and expiry.'], ['shieldCheck', 'Verify', 'Merchant validates the full credential chain locally.']] },
    { n: '03', t: 'Reconcile', net: 'Online', tone: 'aqua', nodes: [['sync', 'Sync', 'Signed records upload idempotently from either side.'], ['database', 'Reconciliation', 'Re-verifies signatures, binding, expiry and aggregate spend.'], ['activity', 'Settlement', 'Merchant receipt settles the hold (simulated in this prototype).']] },
  ];
  return (
    <section id="how" className="scroll-mt-24">
      <div className={`${section} py-20 sm:py-28`}>
        <Head kicker="How OfflinePay works" title="Three phases. Only one needs the network at the moment of sale — and it isn't the sale." center />
        <div className="relative mt-14 grid gap-5 lg:grid-cols-3">
          <div className="pointer-events-none absolute left-0 right-0 top-[30px] hidden h-px bg-gradient-to-r from-aqua/50 via-volt/60 to-aqua/50 lg:block" aria-hidden />
          {phases.map((p, k) => (
            <InView key={p.n} delay={k * 0.08}>
              <div className="relative">
                <div className="flex items-center gap-3">
                  <span className={`relative z-10 flex h-[60px] w-[60px] items-center justify-center rounded-2xl border bg-ink-900 font-mono text-sm font-semibold ${p.tone === 'volt' ? 'border-volt/50 text-volt' : 'border-aqua/40 text-aqua'}`}>{p.n}</span>
                  <div><div className="font-display text-xl font-semibold">{p.t}</div><div className={`text-[11px] font-semibold uppercase tracking-wider ${p.tone === 'volt' ? 'text-amber-300' : 'text-aqua'}`}>{p.net}</div></div>
                </div>
                <div className="mt-5 space-y-3">{p.nodes.map(([i, t, d]) => <ArchNode key={t} icon={i} title={t} sub={d} tone={p.tone === 'volt' ? 'volt' : 'muted'} />)}</div>
              </div>
            </InView>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ institutions */

const INST: { k: string; icon: IconName; t: string; lead: string; points: string[] }[] = [
  { k: 'banks', icon: 'bank', t: 'Banks', lead: 'Extend card and account payments into low-connectivity environments without changing core settlement.', points: ['Allowances drawn from existing accounts', 'Issuer-signed credentials under bank key control', 'Deferred reconciliation into existing ledgers'] },
  { k: 'emis', icon: 'wallet', t: 'EMIs', lead: 'Keep e-money spendable offline while staying within issued-value limits.', points: ['Per-device allowance caps exposure', 'Every offline spend is cryptographically attributable', 'Aggregate overspend surfaces as a held conflict'] },
  { k: 'wallets', icon: 'phone', t: 'Digital wallets', lead: 'Add an offline payment mode to an existing wallet app through the customer module.', points: ['Device-bound, non-extractable keys', 'QR authorization that works in airplane mode', 'Automatic sync and status refresh'] },
  { k: 'psps', icon: 'layers', t: 'Payment service providers', lead: 'Offer offline acceptance as a capability across your merchant base.', points: ['Merchant module verifies without a network round-trip', 'Idempotent sync APIs', 'Proof of every transaction via TrustLens'] },
  { k: 'merchants', icon: 'store', t: 'Merchant ecosystems', lead: 'Markets, transport and events keep selling when the network doesn’t cooperate.', points: ['Permanent store QR — print once', 'Clear “offline verified · settlement pending” states', 'No special hardware required'] },
];

function Institutions() {
  const [k, setK] = useState(INST[0].k);
  const cur = INST.find((x) => x.k === k)!;
  return (
    <section id="institutions" className="scroll-mt-24 border-y border-ink-700/50 bg-ink-900/40"><div className={`${section} py-20 sm:py-28`}>
      <Head kicker="Built for financial institutions" title="Infrastructure that fits beneath the brands customers already trust." sub="OfflinePay is designed to be embedded by regulated institutions and their partners — not to replace them." />
      <div className="mt-12 grid gap-5 lg:grid-cols-[300px_1fr]">
        <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" role="tablist" aria-label="Institution types">
          {INST.map((x) => (
            <button key={x.k} role="tab" aria-selected={k === x.k} onClick={() => setK(x.k)}
              className={`flex shrink-0 items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${k === x.k ? 'border-volt/40 bg-volt/[0.07] text-fg' : 'border-ink-700 bg-ink-900/50 text-fg-muted hover:text-fg'}`}>
              <Icon name={x.icon} className={`h-[18px] w-[18px] ${k === x.k ? 'text-volt' : ''}`} />{x.t}
            </button>
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}
            className="relative overflow-hidden rounded-[1.6rem] border border-ink-700 bg-ink-900/60 p-6 sm:p-9" role="tabpanel">
            <div className="pointer-events-none absolute -right-10 -top-10 opacity-[0.06]" aria-hidden><Mark size={260} tone="mono-light" /></div>
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-volt text-ink-950"><Icon name={cur.icon} /></span>
            <h3 className="mt-6 text-2xl font-semibold sm:text-3xl">{cur.t}</h3>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-fg-muted">{cur.lead}</p>
            <ul className="mt-7 grid gap-3 sm:grid-cols-3">
              {cur.points.map((p) => <li key={p} className="rounded-2xl border border-ink-700 bg-ink-950/60 p-4 text-sm leading-snug text-fg"><Icon name="check" className="mb-2 h-4 w-4 text-volt" />{p}</li>)}
            </ul>
          </motion.div>
        </AnimatePresence>
      </div>
    </div></section>
  );
}

/* ------------------------------------------------------------------ technology & security */

const TECH: { icon: IconName; t: string; d: string; s: Status }[] = [
  { icon: 'key', t: 'Cryptographic authorization', d: 'Each payment is an ECDSA P-256 / SHA-256 signature over a canonical, deterministic payload: amount in integer paisa, merchant, allowance, nonce and expiry.', s: 'live' },
  { icon: 'fingerprint', t: 'Device-bound credentials', d: 'Keys are generated non-extractable in Web Crypto. The issuer embeds the device public key in the signed allowance, binding spend to the device.', s: 'live' },
  { icon: 'shieldCheck', t: 'Local verification', d: 'The merchant checks the issuer signature, customer signature, key binding, merchant identity, expiry, limit and duplicates — with zero network calls.', s: 'live' },
  { icon: 'gauge', t: 'Risk management', d: 'Live: allowance caps, 15-minute payment expiry, device PIN and aggregate double-spend detection. Planned: behavioural risk scoring and dynamic limits.', s: 'partial' },
  { icon: 'layers', t: 'Transaction integrity', d: 'SHA-256 fingerprints of the signed payload, idempotent uploads and conflict detection when the same transaction ID arrives with different content.', s: 'live' },
  { icon: 'sync', t: 'Deferred reconciliation', d: 'The backend re-verifies everything and settles only on the merchant’s receipt. Unclaimed holds can be released after expiry.', s: 'live' },
];

function Technology() {
  return (
    <section id="technology" className="scroll-mt-24 border-y border-ink-700/50 bg-ink-900/40">
      <div className={`${section} py-20 sm:py-28`}>
        <Head kicker="Technology" title="Trust that travels with the payment." sub="Every payment QR carries everything needed to verify it offline: the issuer-signed allowance and the customer’s signature over the transaction." />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TECH.map((x, k) => (
            <InView key={x.t} delay={(k % 3) * 0.06}>
              <motion.div whileHover={{ y: -3 }} className="group h-full rounded-[1.4rem] border border-ink-700 bg-ink-850/70 p-6 transition-colors hover:border-ink-500">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-volt/20 bg-volt/10 text-volt transition group-hover:bg-volt group-hover:text-ink-950"><Icon name={x.icon} /></span>
                  <StatusTag s={x.s} />
                </div>
                <h3 className="mt-5 text-lg font-semibold">{x.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-fg-muted">{x.d}</p>
              </motion.div>
            </InView>
          ))}
        </div>
      </div>
    </section>
  );
}

function Security() {
  const chain = ['Issuer signature on allowance', 'Customer key bound to allowance', 'Customer signature on payment', 'Addressed to this merchant', 'Payment & allowance not expired', 'Within remaining allowance', 'Not seen before on this device'];
  return (
    <section id="security" className={`${section} py-20 sm:py-28`}>
      <div className="grid gap-12 lg:grid-cols-2 lg:items-center">
        <div>
          <Head kicker="Security" title="Verified on the spot. Re-verified at reconciliation." />
          <InView delay={0.05}>
            <p className="mt-5 text-base leading-relaxed text-fg-muted">The merchant device runs the full credential chain before showing “Payment received”. The backend runs it again — plus aggregate spend and conflict checks — before anything settles.</p>
            <div className="mt-6 rounded-2xl border border-amber-400/20 bg-amber-400/5 p-5 text-sm leading-relaxed text-amber-100/90">
              <b className="text-amber-200">Honest limits.</b> Software-only offline payments cannot prevent double-spending globally while devices are disconnected.
              Exposure is capped by the reserved allowance, every spend is signed and attributable, and conflicts are held for review at reconciliation.
              Hardware-backed keys and secure elements are on the roadmap.
            </div>
          </InView>
        </div>
        <InView delay={0.1}>
          <div className="rounded-[1.6rem] border border-ink-700 bg-ink-900/70 p-6 sm:p-8">
            <div className="flex items-center justify-between"><span className="font-mono text-xs text-fg-dim">merchant-device · offline</span><span className="inline-flex items-center gap-1.5 text-xs text-amber-300"><Icon name="wifiOff" className="h-3.5 w-3.5" />no network</span></div>
            <ul className="mt-5 space-y-2.5">
              {chain.map((c, k) => (
                <motion.li key={c} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.15 + k * 0.09 }}
                  className="flex items-center gap-3 rounded-xl border border-ink-700 bg-ink-950/60 px-3.5 py-2.5 text-sm">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-volt text-ink-950"><Icon name="check" className="h-3 w-3" /></span>{c}
                  <span className="ml-auto font-mono text-[10px] text-fg-dim">pass</span>
                </motion.li>
              ))}
            </ul>
            <div className="mt-5 flex items-center justify-between rounded-xl bg-volt/10 px-4 py-3 text-sm"><span className="font-semibold text-volt-soft">Payment received · offline verified</span><span className="font-mono text-xs text-fg-dim">7/7</span></div>
          </div>
        </InView>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ product architecture */

const PRODUCT: { icon: IconName; t: string; d: string; s: Status; note: string }[] = [
  { icon: 'phone', t: 'Customer SDK', d: 'Device keys, allowance storage, offline signing, sync and hold release.', s: 'partial', note: 'Live as the web/Android wallet module; packaged SDK planned' },
  { icon: 'store', t: 'Merchant SDK', d: 'Issuer key caching, offline verification, receipts and sync.', s: 'partial', note: 'Live as the POS module; packaged SDK planned' },
  { icon: 'plug', t: 'Authorization APIs', d: 'Allowance issuance with atomic fund reservation and issuer signing.', s: 'live', note: 'REST + OpenAPI' },
  { icon: 'shieldCheck', t: 'Verification services', d: 'Shared verifier on device and server-side re-verification.', s: 'live', note: '12 offline checks' },
  { icon: 'gauge', t: 'Risk engine', d: 'Rule-based limits today; adaptive scoring and velocity rules next.', s: 'roadmap', note: 'Basic rules live' },
  { icon: 'database', t: 'Reconciliation engine', d: 'Idempotent, row-locked aggregate checks, holds, releases and conflicts.', s: 'live', note: 'PostgreSQL' },
  { icon: 'activity', t: 'Partner dashboard', d: 'Reconciliation console, sync log and TrustLens proofs for operators.', s: 'partial', note: 'Single-tenant console live; multi-tenant planned' },
];

function Product() {
  return (
    <section id="product" className={`${section} py-20 sm:py-28`}>
      <Head kicker="Product architecture" title="Modular by design." sub="Each layer can be adopted independently. Status labels show what runs in this prototype today and what is planned." />
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRODUCT.map((p, k) => (
          <InView key={p.t} delay={(k % 4) * 0.05} className={k === 0 ? 'lg:col-span-2' : ''}>
            <div className="flex h-full flex-col rounded-[1.4rem] border border-ink-700 bg-ink-900/60 p-5 transition hover:border-ink-500">
              <div className="flex items-center justify-between gap-2"><Icon name={p.icon} className="h-5 w-5 text-volt" /><StatusTag s={p.s} /></div>
              <h3 className="mt-4 font-semibold">{p.t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{p.d}</p>
              <div className="mt-auto pt-4 font-mono text-[11px] text-fg-dim">{p.note}</div>
            </div>
          </InView>
        ))}
        <InView delay={0.2}>
          <div className="flex h-full flex-col justify-between rounded-[1.4rem] border border-dashed border-ink-600 p-5">
            <div className="text-sm text-fg-muted">Not in this iteration: NFC, Bluetooth and audio transfer. QR is the only device-to-device channel.</div>
            <a href={`${getApiBase()}/api/docs`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-volt hover:underline">API reference <Icon name="arrowUpRight" className="h-4 w-4" /></a>
          </div>
        </InView>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ demo access, about, CTA, footer */

function DemoAccess() {
  const cards: { to: string; icon: IconName; t: string; d: string; cred: string; primary?: boolean }[] = [
    { to: '/c', icon: 'wallet', t: 'Customer wallet', d: 'Reserve an allowance, scan, authorize with a PIN and pay.', cred: 'ali / demo123', primary: true },
    { to: '/m', icon: 'store', t: 'Merchant POS', d: 'Show your store QR, scan payments and verify them offline.', cred: 'restaurant / demo123' },
    { to: '/admin', icon: 'activity', t: 'Back office', d: 'Reconciliation, holds, conflicts, sync log and proofs.', cred: 'Operator password' },
  ];
  return (
    <section id="demo" className={`${section} pb-20 sm:pb-28`}>
      <InView>
        <div className="relative overflow-hidden rounded-[2rem] border border-ink-700 bg-ink-900/70 p-6 sm:p-10">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-volt/10 blur-3xl" aria-hidden />
          <div className="relative grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <div><Kicker>Live demo</Kicker><h2 className="mt-4 text-3xl font-semibold sm:text-4xl">Run a real offline payment in two browser windows.</h2>
              <p className="mt-3 max-w-xl text-fg-muted">Open the wallet and the POS side by side, then use the connectivity pill to take both offline.</p></div>
            <div className="hidden lg:block"><FauxQR size={88} seed={21} /></div>
          </div>
          <div className="relative mt-8 grid gap-4 md:grid-cols-3">
            {cards.map((c) => (
              <Link key={c.to} to={c.to} className={`group flex flex-col rounded-2xl border p-5 transition ${c.primary ? 'border-volt/40 bg-volt/10 hover:bg-volt/15' : 'border-ink-600 bg-ink-850/80 hover:border-ink-500'}`}>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${c.primary ? 'bg-volt text-ink-950' : 'bg-ink-700 text-fg'}`}><Icon name={c.icon} /></span>
                <div className="mt-4 font-semibold">{c.t}</div>
                <div className="mt-1 text-sm text-fg-muted">{c.d}</div>
                <div className="mt-auto flex items-center justify-between pt-5"><span className="font-mono text-xs text-fg-dim">{c.cred}</span><Icon name="arrowRight" className="h-4 w-4 text-fg-muted transition group-hover:translate-x-1 group-hover:text-volt" /></div>
              </Link>
            ))}
          </div>
        </div>
      </InView>
    </section>
  );
}

function About() {
  return (
    <section id="about" className="scroll-mt-24 border-y border-ink-700/50 bg-ink-900/40">
      <div className={`${section} grid gap-10 py-20 sm:py-24 lg:grid-cols-[1fr_1.2fr]`}>
        <Head kicker="About" title="Financial continuity, by design." />
        <InView delay={0.05} className="space-y-4 text-base leading-relaxed text-fg-muted">
          <p>OfflinePay is a proposed offline payment infrastructure platform. Our premise is simple: a payment should not depend on a live connection at the moment of sale — only on trust that can be verified locally and reconciled later.</p>
          <p>This site runs a working prototype: real device keys, real signatures, real offline verification and real reconciliation against PostgreSQL. The issuer and settlement are simulated — OfflinePay is not connected to any bank or payment network yet.</p>
        </InView>
      </div>
    </section>
  );
}

function FinalCTA() {
  return (
    <section id="contact" className={`${section} py-20 sm:py-28`}>
      <InView>
        <div className="relative overflow-hidden rounded-[2rem] border border-volt/25 bg-[radial-gradient(60rem_24rem_at_50%_-20%,rgb(198_244_50/0.16),transparent_60%),var(--color-ink-900)] px-6 py-16 text-center sm:px-12 sm:py-20">
          <div className="grid-lines pointer-events-none absolute inset-0" aria-hidden />
          <div className="relative">
            <div className="mx-auto w-fit"><Mark size={56} animated /></div>
            <h2 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-[1.05] sm:text-6xl">Let&apos;s make payments independent of connectivity.</h2>
            <p className="mx-auto mt-5 max-w-xl text-fg-muted">For banks, EMIs, wallets and payment partners exploring offline acceptance. Start with the live demo, then talk to us about a pilot.</p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl bg-fg px-6 py-3.5 text-sm font-semibold text-ink-950 transition hover:bg-white">Get in touch <Icon name="arrowUpRight" className="h-4 w-4" /></a>
              <Link to="/c" className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-600 bg-ink-850/70 px-6 py-3.5 text-sm font-semibold hover:bg-ink-800">Open the live demo</Link>
            </div>
          </div>
        </div>
      </InView>
    </section>
  );
}

function Footer() {
  const cols: [string, [string, string, boolean?][]][] = [
    ['Product', [['Customer wallet', '/c'], ['Merchant POS', '/m'], ['Back office', '/admin'], ['How it works', '#how']]],
    ['Company', [['About', '#about'], ['For institutions', '#institutions'], ['Security', '#security'], ['Contact', '#contact']]],
    ['Developers', [['API reference', `${getApiBase()}/api/docs`, true], ['GitHub', REPO, true]]],
  ];
  return (
    <footer className="border-t border-ink-700/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-fg-muted">Payments shouldn&apos;t stop when the internet does.</p>
          <p className="mt-3 text-xs leading-relaxed text-fg-dim">Prototype. Issuer and settlement are simulated; OfflinePay is not connected to any bank or payment network.</p>
        </div>
        {cols.map(([h, links]) => (
          <div key={h} className="space-y-2.5 text-sm">
            <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-fg-dim">{h}</div>
            {links.map(([l, href, ext]) => href.startsWith('/') && !ext
              ? <Link key={l} to={href} className="block text-fg-muted hover:text-fg">{l}</Link>
              : <a key={l} href={href} {...(ext ? { target: '_blank', rel: 'noreferrer' } : {})} className="block text-fg-muted hover:text-fg">{l}</a>)}
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl flex-col gap-4 border-t border-ink-700/50 px-5 py-6 text-xs text-fg-dim sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>© {new Date().getFullYear()} OfflinePay</span>
        <ServerSetting />
      </div>
    </footer>
  );
}

export function Landing() {
  return (
    <div className="app-bg min-h-screen overflow-x-clip">
      <Nav />
      <main>
        <Hero />
        <Problem />
        <section className="scroll-mt-24 border-y border-ink-700/50 bg-ink-900/40" aria-labelledby="flow-title">
          <div className={`${section} py-20 sm:py-28`}>
            <Head kicker="See it work" title={<span id="flow-title">One payment, start to finish — with the network gone.</span>} sub="Step through what happens on each device. Tap any step." />
            <div className="mt-12"><FlowDemo /></div>
          </div>
        </section>
        <HowItWorks />
        <Technology />
        <Security />
        <Institutions />
        <Product />
        <DemoAccess />
        <About />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
}
