import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useAnimationControls } from 'framer-motion';
import { Icon } from './icons';
import { Modal } from './ui';
import { PIN_LENGTH, hasPin, setPin, verifyPin } from '../lib/pin';

/**
 * Payment authorization sheet. First use: create + confirm a device PIN. Afterwards: verify it.
 * Calls onAuthorized only after the PIN check passes on this device.
 */
export function PinSheet({ open, onClose, onAuthorized, title }: { open: boolean; onClose: () => void; onAuthorized: () => void; title: string }) {
  const [mode, setMode] = useState<'loading' | 'create' | 'confirm' | 'verify'>('loading');
  const [first, setFirst] = useState('');
  const [pin, setPinVal] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const shake = useAnimationControls();

  useEffect(() => {
    if (!open) return;
    setPinVal(''); setFirst(''); setMsg(''); setMode('loading');
    hasPin().then((h) => setMode(h ? 'verify' : 'create'));
  }, [open]);

  const fail = useCallback((m: string) => {
    setMsg(m); setPinVal('');
    shake.start({ x: [0, -10, 10, -6, 6, 0], transition: { duration: 0.35 } });
  }, [shake]);

  const submit = useCallback(async (value: string) => {
    if (mode === 'create') { setFirst(value); setPinVal(''); setMsg(''); setMode('confirm'); return; }
    setBusy(true);
    try {
      if (mode === 'confirm') {
        if (value !== first) { setMode('create'); setFirst(''); return fail('PINs did not match — choose your PIN again.'); }
        await setPin(value);
        onAuthorized();
        return;
      }
      const r = await verifyPin(value);
      if (r.ok) return onAuthorized();
      if (r.lockedForMs) return fail(`Too many attempts. Try again in ${Math.ceil(r.lockedForMs / 1000)}s.`);
      fail(`Incorrect PIN · ${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? '' : 's'} left`);
    } finally {
      setBusy(false);
    }
  }, [mode, first, fail, onAuthorized]);

  // Side effects stay out of state updaters (StrictMode runs updaters twice). `submitting` guarantees one submit per PIN.
  const submitting = useRef(false);
  const press = useCallback((d: string) => {
    if (busy || mode === 'loading' || submitting.current) return;
    if (d === 'del') { setPinVal(pin.slice(0, -1)); return; }
    if (pin.length >= PIN_LENGTH) return;
    const next = pin + d;
    setPinVal(next);
    if (next.length === PIN_LENGTH) {
      submitting.current = true;
      setTimeout(() => { submit(next).finally(() => { submitting.current = false; }); }, 120);
    }
  }, [busy, mode, pin, submit]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, press]);

  const heading = mode === 'create' ? 'Create a payment PIN' : mode === 'confirm' ? 'Confirm your PIN' : 'Enter payment PIN';
  const sub = mode === 'verify' ? 'Authorizes signing on this device.' : `Choose ${PIN_LENGTH} digits. It stays on this device as a salted hash and protects every offline payment.`;
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="mx-auto max-w-xs pb-2 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-volt/25 bg-volt/10 text-volt"><Icon name="lock" /></span>
        <div className="mt-4 font-display text-lg font-semibold" aria-live="polite">{heading}</div>
        <p className="mt-1 text-xs leading-relaxed text-fg-muted">{sub}</p>
        <motion.div animate={shake} className="mt-6 flex justify-center gap-4" aria-label={`${pin.length} of ${PIN_LENGTH} digits entered`}>
          {Array.from({ length: PIN_LENGTH }).map((_, i) => (
            <motion.span key={i} animate={{ scale: i < pin.length ? 1 : 0.8 }} className={`h-3.5 w-3.5 rounded-full border ${i < pin.length ? 'border-volt bg-volt' : 'border-ink-500'}`} />
          ))}
        </motion.div>
        <div className="mt-3 h-5 text-xs text-red-300" role="alert">{msg}</div>
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d) => d === '' ? <span key="blank" /> : (
            <motion.button key={d} type="button" whileTap={{ scale: 0.92 }} onClick={() => press(d)} disabled={busy}
              aria-label={d === 'del' ? 'Delete digit' : `Digit ${d}`}
              className="flex h-14 items-center justify-center rounded-2xl border border-ink-600 bg-ink-800 font-display text-xl font-semibold transition hover:border-ink-500 hover:bg-ink-700 disabled:opacity-50">
              {d === 'del' ? <Icon name="delete" className="h-5 w-5 text-fg-muted" /> : d}
            </motion.button>
          ))}
        </div>
        <p className="mt-4 text-[11px] text-fg-dim">Forgot it? Sign in again with your password to reset the PIN.</p>
      </div>
    </Modal>
  );
}
