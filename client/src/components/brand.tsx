/**
 * OfflinePay identity — "The Relay" mark.
 *
 * Two arcs of one circle, separated by a diagonal gap: two devices that are not connected.
 * The diamond in the centre is the signed payment token. It sits on the same diagonal as the gap,
 * so the eye reads it as passing through — value crossing where there is no link.
 * Geometry: 48-unit grid, circle r=17, stroke 5.5, gaps of 40° centred on 45°/225°, token half-diagonal 6.5.
 */
import { motion } from 'framer-motion';

export const BRAND = {
  ink: '#04070e',
  navy: '#0a1122',
  fg: '#f4f7fb',
  token: '#c6f432', // Relay Lime — the signed token, success
  signal: '#38d6f0', // Signal Cyan — data, connectivity
};

export const ARC_A = 'M39.41 16.82A17 17 0 0 1 16.82 39.41';
export const ARC_B = 'M8.59 31.18A17 17 0 0 1 31.18 8.59';
export const TOKEN = 'M24 17.5L30.5 24L24 30.5L17.5 24Z';

type Tone = 'dark' | 'light' | 'mono-light' | 'mono-dark';
const tones: Record<Tone, { arc: string; token: string; trail: string }> = {
  dark: { arc: BRAND.fg, token: BRAND.token, trail: BRAND.token },
  light: { arc: BRAND.ink, token: '#7da800', trail: '#7da800' },
  'mono-light': { arc: BRAND.fg, token: BRAND.fg, trail: BRAND.fg },
  'mono-dark': { arc: BRAND.ink, token: BRAND.ink, trail: BRAND.ink },
};

/** The standalone symbol. `animated` adds a subtle relay pulse (respects reduced motion via MotionConfig). */
export function Mark({ size = 32, tone = 'dark', animated = false, className }: { size?: number; tone?: Tone; animated?: boolean; className?: string }) {
  const t = tones[tone];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden fill="none">
      <path d={ARC_A} stroke={t.arc} strokeWidth="5.5" strokeLinecap="round" />
      <path d={ARC_B} stroke={t.arc} strokeWidth="5.5" strokeLinecap="round" />
      {animated ? (
        <>
          <motion.circle cx="36" cy="12" r="2.2" fill={t.trail} initial={{ opacity: 0.15 }} animate={{ opacity: [0.15, 0.9, 0.15] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} />
          <motion.circle cx="12" cy="36" r="2.2" fill={t.trail} initial={{ opacity: 0.9 }} animate={{ opacity: [0.9, 0.15, 0.9] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} />
          <motion.path d={TOKEN} fill={t.token} style={{ transformOrigin: '24px 24px' }}
            animate={{ rotate: [0, 90, 90, 180] }} transition={{ duration: 4.8, repeat: Infinity, ease: [0.65, 0, 0.35, 1], times: [0, 0.35, 0.5, 0.85] }} />
        </>
      ) : (
        <path d={TOKEN} fill={t.token} />
      )}
    </svg>
  );
}

/** App-icon container: midnight tile with the mark. */
export function AppIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden fill="none">
      <rect width="48" height="48" rx="12" fill={BRAND.navy} />
      <rect x="0.5" y="0.5" width="47" height="47" rx="11.5" stroke="rgb(255 255 255 / 0.08)" />
      <g transform="translate(7.2 7.2) scale(0.7)">
        <path d={ARC_A} stroke={BRAND.fg} strokeWidth="5.5" strokeLinecap="round" />
        <path d={ARC_B} stroke={BRAND.fg} strokeWidth="5.5" strokeLinecap="round" />
        <path d={TOKEN} fill={BRAND.token} />
      </g>
    </svg>
  );
}

/** Primary horizontal logo: symbol + wordmark. */
export function Logo({ size = 30, withText = true, tone = 'dark', animated = false }: { size?: number; withText?: boolean; tone?: Tone; animated?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="OfflinePay">
      <Mark size={size} tone={tone} animated={animated} />
      {withText && (
        <span className={`font-display text-[17px] font-semibold tracking-[-0.03em] ${tone === 'light' || tone === 'mono-dark' ? 'text-ink-950' : 'text-fg'}`}>
          Offline<span className={tone === 'dark' ? 'text-volt' : ''}>Pay</span>
        </span>
      )}
    </span>
  );
}
