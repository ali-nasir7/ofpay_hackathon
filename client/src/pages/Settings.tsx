import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Btn, Card, KV, SectionTitle, Shell, toast } from '../components/ui';
import { Icon, type IconName } from '../components/icons';
import { PinSheet } from '../components/PinPad';
import * as db from '../lib/db';
import { clearPin, hasPin } from '../lib/pin';
import { getApiBase } from '../lib/net';
import type { Session } from '../lib/types';
import { Logout, ServerSetting } from './Common';

function Row({ icon, title, sub, right }: { icon: IconName; title: string; sub: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-ink-600 bg-ink-800 text-fg-muted"><Icon name={icon} className="h-[18px] w-[18px]" /></span>
      <div className="min-w-0 flex-1"><div className="text-sm font-medium">{title}</div><div className="truncate text-xs text-fg-dim">{sub}</div></div>
      {right}
    </div>
  );
}

const Pill = ({ ok, yes, no }: { ok: boolean; yes: string; no: string }) => (
  <span className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${ok ? 'border-volt/30 bg-volt/10 text-volt-soft' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>{ok ? yes : no}</span>
);

export function CustomerSettings({ s }: { s: Session }) {
  const [pin, setPin] = useState<boolean>();
  const [key, setKey] = useState<boolean>();
  const [pending, setPending] = useState(0);
  const [sheet, setSheet] = useState<'off' | 'verify' | 'create'>('off');
  const load = async () => {
    setPin(await hasPin());
    setKey(!!(await db.getDeviceKey()));
    setPending((await db.listTxs()).filter((t) => !t.syncedAt).length);
  };
  useEffect(() => { load(); }, []);
  const afterVerify = async () => { await clearPin(); setSheet('create'); };
  const afterCreate = async () => { setSheet('off'); toast('Payment PIN updated', 'success'); load(); };
  return (
    <Shell role="customer" session={s} title="Account">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle>Profile</SectionTitle>
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-volt font-display text-xl font-bold text-ink-950">{s.profile.name[0]}</span>
            <div><div className="font-display text-lg font-semibold">{s.profile.name}</div><div className="font-mono text-xs text-fg-dim">{s.profile.id}</div></div>
          </div>
          <div className="mt-4 divide-y divide-ink-700/70"><KV k="Role" v="Customer wallet" mono={false} /><KV k="Server" v={getApiBase() || 'same origin'} /></div>
        </Card>
        <Card>
          <SectionTitle>Device security</SectionTitle>
          <div className="divide-y divide-ink-700/70">
            <Row icon="key" title="Device signing key" sub="ECDSA P-256 · non-extractable · never leaves this device" right={key === undefined ? null : <Pill ok={key} yes="Active" no="Not created" />} />
            <Row icon="lock" title="Payment PIN" sub="Required before every offline payment" right={pin === undefined ? null : <Pill ok={pin} yes="Set" no="Set on first payment" />} />
          </div>
          {pin && <div className="mt-3"><Btn variant="secondary" size="sm" icon="lock" onClick={() => setSheet('verify')}>Change payment PIN</Btn></div>}
          <p className="mt-3 text-[11px] leading-relaxed text-fg-dim">Biometric unlock is not available in this web build. The PIN is stored only as a salted hash on this device and resets when you sign in with your password.</p>
        </Card>
        <Card>
          <SectionTitle>Sync</SectionTitle>
          <Row icon="sync" title={pending ? `${pending} payment(s) waiting to upload` : 'Everything uploaded'} sub="Uploads automatically whenever you are online" />
          <Link to="/c/sync"><Btn variant="secondary" size="sm" icon="sync">Open sync center</Btn></Link>
        </Card>
        <Card>
          <SectionTitle>Connection</SectionTitle>
          <ServerSetting />
          <div className="mt-5 max-w-xs"><Logout role="customer" /></div>
        </Card>
      </div>
      <PinSheet open={sheet === 'verify'} onClose={() => setSheet('off')} onAuthorized={afterVerify} title="Confirm current PIN" />
      <PinSheet open={sheet === 'create'} onClose={() => { setSheet('off'); load(); }} onAuthorized={afterCreate} title="New payment PIN" />
    </Shell>
  );
}

export function MerchantSettings({ s }: { s: Session }) {
  const [issuer, setIssuer] = useState<{ kid: string; fetchedAt: string }>();
  const [pending, setPending] = useState(0);
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  useEffect(() => {
    db.getIssuerKeyCache().then(setIssuer);
    db.listReceipts().then((r) => setPending(r.filter((x) => !x.syncedAt).length));
  }, []);
  return (
    <Shell role="merchant" session={s} title="Account">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle>Merchant profile</SectionTitle>
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-ink-600 bg-ink-800 text-volt"><Icon name="store" /></span>
            <div><div className="font-display text-lg font-semibold">{s.profile.name}</div><div className="font-mono text-xs text-fg-dim">{s.profile.id}</div></div>
          </div>
          <div className="mt-4"><Link to="/m/receive"><Btn variant="secondary" size="sm" icon="qr">View &amp; print store QR</Btn></Link></div>
        </Card>
        <Card>
          <SectionTitle>Offline verification</SectionTitle>
          <div className="divide-y divide-ink-700/70">
            <Row icon="shieldCheck" title="Issuer public key" sub={issuer ? `${issuer.kid} · cached ${new Date(issuer.fetchedAt).toLocaleString()}` : 'Go online once to download it'} right={<Pill ok={!!issuer} yes="Cached" no="Missing" />} />
            <Row icon="sync" title={pending ? `${pending} receipt(s) waiting to upload` : 'All receipts uploaded'} sub="Uploads automatically whenever you are online" />
            <Row icon="bell" title="Payment notifications" sub="Vibrate and notify when a payment is verified" right={<Pill ok={perm === 'granted'} yes="On" no="Off" />} />
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Link to="/m/sync"><Btn variant="secondary" size="sm" icon="sync">Sync center</Btn></Link>
            {perm !== 'granted' && typeof Notification !== 'undefined' && <Btn variant="secondary" size="sm" icon="bell" onClick={async () => setPerm(await Notification.requestPermission())}>Enable notifications</Btn>}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <SectionTitle>Connection</SectionTitle>
          <ServerSetting />
          <div className="mt-5 max-w-xs"><Logout role="merchant" /></div>
        </Card>
      </div>
    </Shell>
  );
}
