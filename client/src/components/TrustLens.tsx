import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Alert, Badge, Btn, Card, CopyButton, KV, Logo, SectionTitle, Skeleton, statusLabel, toast } from './ui';
import { Icon } from './icons';
import { pkr } from '../lib/net';
import { txFingerprint, type CheckState, type ProofModel, type StageState } from '../lib/proof';

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString() : undefined);

/** Interactive payment proof. `load` must build the proof from real data (see lib/proof.ts). */
export function TrustLens({ load }: { load: () => Promise<ProofModel | null> }) {
  const [p, setP] = useState<ProofModel | null | undefined>();
  const [fp, setFp] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    setErr('');
    try {
      const m = await load();
      setP(m);
      if (m) setFp(await txFingerprint(m.tx));
    } catch (e: any) {
      setErr(e.message ?? String(e));
      setP((x) => x ?? null);
    } finally {
      setBusy(false);
    }
  }, [load]);

  useEffect(() => { run(); }, [run]);

  if (p === undefined) {
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-40" />
        <div className="grid gap-4 lg:grid-cols-5"><Skeleton className="h-96 lg:col-span-3" /><Skeleton className="h-96 lg:col-span-2" /></div>
      </div>
    );
  }
  if (!p) return <Alert kind="error">{err || 'Transaction not found on this device.'}</Alert>;

  const counterparty = p.viewer === 'customer'
    ? { label: 'Paid to', value: p.merchantName ?? p.tx.merchantId }
    : { label: 'From customer', value: p.tx.customerId };
  const passed = p.checks.filter((c) => c.state === 'pass').length;
  const failed = p.checks.some((c) => c.state === 'fail');

  const shareText = [
    `OfflinePay receipt`,
    `${pkr(p.tx.amountPaisa)} — ${statusLabel(p.headline)}`,
    `Merchant: ${p.merchantName ?? p.tx.merchantId}`,
    `Customer: ${p.tx.customerId}`,
    `Transaction: ${p.tx.txId}`,
    `Time: ${fmt(p.tx.timestamp)}`,
    fp ? `SHA-256 fingerprint: ${fp}` : '',
  ].filter(Boolean).join('\n');

  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: 'OfflinePay receipt', text: shareText }); return; } catch { /* user cancelled */ return; }
    }
    try { await navigator.clipboard.writeText(shareText); toast('Receipt copied — sharing not supported here', 'success'); } catch { toast('Could not copy receipt', 'error'); }
  };

  return (
    <div className="space-y-5">
      {/* Hero */}
      <Card glass className="no-print relative overflow-hidden">
        <div className={`pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full blur-3xl ${failed ? 'bg-red-500/15' : 'bg-volt/15'}`} aria-hidden />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-dim">
              <Icon name="shieldCheck" className="h-4 w-4 text-volt" /> TrustLens · Payment proof
            </div>
            <div className="tabular mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{pkr(p.tx.amountPaisa)}</div>
            <div className="mt-2 text-sm text-fg-muted">{counterparty.label} <span className="text-fg">{counterparty.value}</span></div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Badge s={p.headline} />
            {p.settlement && <Badge s={p.settlement} />}
            <div className="mt-1 text-xs text-fg-dim"><span className="tabular text-fg">{passed}</span> of {p.checks.length} checks confirmed</div>
          </div>
        </div>
        {p.reason && <div className="relative mt-4"><Alert kind="error">{p.reason}</Alert></div>}
        {p.serverLookup === 'offline' && <div className="relative mt-4"><Alert kind="warn">Offline — showing what this device knows. Backend stages update after reconnecting.</Alert></div>}
        <div className="relative mt-5 flex flex-wrap gap-2">
          <CopyButton text={p.tx.txId} label="Copy transaction ID" />
          {fp && <CopyButton text={fp} label="Copy fingerprint" />}
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:text-fg"><Icon name="printer" className="h-3.5 w-3.5" />Print / Save PDF</button>
          <button onClick={share} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:text-fg"><Icon name="share" className="h-3.5 w-3.5" />Share</button>
          <button onClick={run} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-ink-600 bg-ink-800 px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:text-fg disabled:opacity-50"><Icon name="refresh" className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />Refresh</button>
        </div>
      </Card>

      <div className="no-print grid gap-5 lg:grid-cols-5">
        {/* Timeline */}
        <Card className="lg:col-span-3">
          <SectionTitle>Payment lifecycle</SectionTitle>
          <ol className="relative">
            {p.stages.map((st, i) => (
              <motion.li key={st.key} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08, duration: 0.35 }}
                className="relative flex gap-4 pb-6 last:pb-0">
                {i < p.stages.length - 1 && (
                  <span className="absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-px overflow-hidden bg-ink-600" aria-hidden>
                    {st.state === 'done' && (
                      <motion.span className="block w-full bg-gradient-to-b from-volt to-volt/30" initial={{ height: 0 }} animate={{ height: '100%' }} transition={{ delay: i * 0.08 + 0.2, duration: 0.5 }} />
                    )}
                  </span>
                )}
                <StageDot state={st.state} />
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`text-sm font-semibold ${st.state === 'pending' || st.state === 'unknown' ? 'text-fg-muted' : 'text-fg'}`}>{st.title}</span>
                    <StageTag state={st.state} />
                  </div>
                  <div className="mt-0.5 text-xs text-fg-dim">{st.at ? fmt(st.at) : st.state === 'done' ? 'Time not recorded' : '—'}</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">{st.detail}</p>
                </div>
              </motion.li>
            ))}
          </ol>
        </Card>

        {/* Verification panel */}
        <Card className="lg:col-span-2">
          <SectionTitle>Trust verification</SectionTitle>
          <ul className="space-y-2">
            {p.checks.map((c, i) => (
              <motion.li key={c.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.05 }}
                className={`rounded-xl border p-3 ${c.state === 'pass' ? 'border-volt/20 bg-volt/[0.04]' : c.state === 'fail' ? 'border-red-500/30 bg-red-500/[0.06]' : 'border-ink-700 bg-ink-900/50'}`}>
                <div className="flex items-start gap-2.5">
                  <CheckIcon state={c.state} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-fg">{c.label}</span>
                      <span className={`text-[10px] font-semibold uppercase tracking-wide ${checkTone(c.state)}`}>{checkText(c.state)}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-fg-dim">{c.source}</div>
                    {c.detail && <div className="mt-1 break-words font-mono text-[10px] text-fg-muted">{c.detail}</div>}
                  </div>
                </div>
              </motion.li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Fingerprint */}
      <Card className="no-print">
        <SectionTitle action={fp ? <CopyButton text={fp} /> : undefined}>
          <span className="inline-flex items-center gap-2"><Icon name="fingerprint" className="h-4 w-4 text-aqua" /> Transaction fingerprint</span>
        </SectionTitle>
        {fp ? (
          <div className="rounded-xl border border-aqua/20 bg-ink-950/60 p-4 font-mono text-[13px] leading-7 tracking-wider text-cyan-100">
            {fp.match(/.{1,8}/g)!.map((g, i) => <span key={i} className={i % 2 ? 'text-cyan-100' : 'text-aqua'}>{g} </span>)}
          </div>
        ) : <Skeleton className="h-16" />}
        <div className="mt-4 grid gap-3 text-xs leading-relaxed text-fg-muted sm:grid-cols-2">
          <div className="rounded-xl border border-ink-700 bg-ink-900/50 p-3">
            <div className="mb-1 font-semibold text-fg">Fingerprint (SHA-256)</div>
            A hash of the exact canonical payload that was signed. Anyone can recompute it to check the record wasn&apos;t altered. It does not prove who created it.
          </div>
          <div className="rounded-xl border border-ink-700 bg-ink-900/50 p-3">
            <div className="mb-1 font-semibold text-fg">Digital signature (ECDSA P-256)</div>
            Proves the customer&apos;s device key authorized this payload. Preview: <span className="font-mono text-fg">{p.sigPreview}</span>. Private keys are never shown or transmitted.
          </div>
        </div>
      </Card>

      {/* Printable receipt */}
      <Card className="print-area">
        <div className="flex items-center justify-between">
          <Logo />
          <span className="text-[11px] uppercase tracking-[0.18em] text-fg-dim">Digital receipt</span>
        </div>
        <div className="my-5 border-t border-dashed border-ink-600" />
        <div className="text-center">
          <div className="text-xs uppercase tracking-[0.18em] text-fg-dim">Amount</div>
          <div className="tabular mt-1 text-4xl font-semibold">{pkr(p.tx.amountPaisa)}</div>
          <div className="mt-1 text-xs text-fg-muted">{p.tx.currency} · {statusLabel(p.headline)}{p.settlement ? ` · ${statusLabel(p.settlement)}` : ''}</div>
        </div>
        <div className="my-5 border-t border-dashed border-ink-600" />
        <div className="divide-y divide-ink-700/70">
          <KV k="Merchant" v={p.merchantName ? `${p.merchantName} (${p.tx.merchantId})` : p.tx.merchantId} />
          <KV k="Customer" v={p.tx.customerId} />
          <KV k="Transaction ID" v={p.tx.txId} />
          <KV k="Request" v={p.tx.requestId ?? '—'} />
          <KV k="Signed at" v={fmt(p.tx.timestamp)} />
          <KV k="Verification" v={`${passed}/${p.checks.length} checks confirmed${failed ? ' · issues found' : ''}`} mono={false} />
          <KV k="Sync status" v={p.server ? `${statusLabel(p.server.status)} (${fmt(p.server.updatedAt)})` : 'Not yet synchronized'} mono={false} />
          {fp && <KV k="SHA-256 fingerprint" v={fp} />}
        </div>
        <p className="mt-5 text-[10px] leading-relaxed text-fg-dim">
          Offline verification is immediate; settlement is deferred and simulated in this demo. No real bank is involved. Generated {new Date().toLocaleString()}.
        </p>
      </Card>

      <div className="no-print grid gap-2 sm:grid-cols-2">
        <Btn variant="secondary" icon="printer" onClick={() => window.print()}>Print / Save as PDF</Btn>
        <Btn variant="secondary" icon="share" onClick={share}>Share receipt</Btn>
      </div>
    </div>
  );
}

function StageDot({ state }: { state: StageState }) {
  const base = 'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border';
  if (state === 'done') return <span className={`${base} border-volt/50 bg-volt/15 text-volt shadow-[0_0_18px_-2px_rgb(198_244_50/0.5)]`}><Icon name="check" className="h-4 w-4" /></span>;
  if (state === 'failed') return <span className={`${base} border-red-500/50 bg-red-500/15 text-red-300`}><Icon name="x" className="h-4 w-4" /></span>;
  if (state === 'current') return (
    <span className={`${base} border-amber-400/50 bg-amber-400/10 text-amber-300`}>
      <span className="absolute inset-0 animate-ping rounded-full border border-amber-400/40 motion-reduce:animate-none" />
      <Icon name="clock" className="h-4 w-4" />
    </span>
  );
  if (state === 'unknown') return <span className={`${base} border-dashed border-ink-500 bg-ink-900 text-fg-dim`}><span className="text-xs font-semibold">?</span></span>;
  return <span className={`${base} border-ink-600 bg-ink-900 text-fg-dim`}><span className="h-1.5 w-1.5 rounded-full bg-ink-500" /></span>;
}

function StageTag({ state }: { state: StageState }) {
  const m: Record<StageState, [string, string]> = {
    done: ['Completed', 'text-volt'], current: ['In progress', 'text-amber-300'], failed: ['Failed', 'text-red-300'],
    pending: ['Not yet', 'text-fg-dim'], unknown: ['Not visible here', 'text-fg-dim'],
  };
  return <span className={`text-[10px] font-semibold uppercase tracking-wide ${m[state][1]}`}>{m[state][0]}</span>;
}

const checkText = (s: CheckState) => ({ pass: 'Verified', fail: 'Failed', na: 'Not available', notrun: 'Not verified yet' })[s];
const checkTone = (s: CheckState) => ({ pass: 'text-volt', fail: 'text-red-300', na: 'text-fg-dim', notrun: 'text-amber-300/80' })[s];

function CheckIcon({ state }: { state: CheckState }) {
  if (state === 'pass') return <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-volt text-ink-950 shadow-[0_0_12px_rgb(198_244_50/0.45)]"><Icon name="check" className="h-3 w-3" /></span>;
  if (state === 'fail') return <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-500 text-white"><Icon name="x" className="h-3 w-3" /></span>;
  if (state === 'notrun') return <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-400/40 text-amber-300"><Icon name="clock" className="h-3 w-3" /></span>;
  return <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ink-500 text-fg-dim"><span className="text-[10px] font-bold">—</span></span>;
}
