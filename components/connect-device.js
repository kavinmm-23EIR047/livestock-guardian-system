'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Cpu } from 'lucide-react';
import { api, useApi } from '@/lib/api';
import { ago } from '@/lib/format';
import { useSession, useToast } from '@/components/providers';
import { ErrorNote, Field, Link2, Panel } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { SETUP_PASSWORD } from '@/shared/hardware';

// On Vercel this is the Render address: devices talk to the server directly.
export const serverUrl = () => process.env.DEVICE_SERVER_URL || window.location.origin;
// The address built into the program. Any other one is typed on the setup page of the device.
const BUILT_IN_SERVER = 'https://livestock-guardian-system.onrender.com';

export function CopyBox({ label, value }) {
  const toast = useToast();
  const copy = async () => {
    // navigator.clipboard is missing when the site is opened over plain http on the farm network.
    try { await navigator.clipboard.writeText(value); toast('Copied'); } catch { toast('Select the text and copy it manually', 'bad'); }
  };
  return (
    <div>
      <p className="mb-1 font-semibold">{label}</p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-pre rounded-xl border border-line bg-mist px-3 py-2 text-sm">{value}</code>
        <button className="btn" aria-label={`Copy ${label}`} onClick={copy}><Copy className="size-4" /></button>
      </div>
    </div>
  );
}

/** Puts the device program on a new ESP32 from the browser. Only Chrome and Edge on a computer can do this. */
export function InstallButton() {
  const [state, setState] = useState('loading');
  useEffect(() => {
    if (!('serial' in navigator)) { setState('unsupported'); return; }
    import('esp-web-tools/dist/install-button.js').then(() => setState('ready'), () => setState('failed'));
  }, []);
  if (state === 'unsupported') return <p className="rounded-xl bg-warn-pale p-3 text-warn">{tr('To install, open this page in Chrome or Edge on a computer. Devices that already have the program do not need this step.')}</p>;
  if (state === 'failed') return <p className="rounded-xl bg-warn-pale p-3 text-warn">{tr('The installer could not be loaded. Reload the page.')}</p>;
  if (state === 'loading') return <button className="btn" disabled>{tr('Loading')}</button>;
  return (
    <esp-web-install-button manifest="/firmware/manifest.json">
      <button slot="activate" className="btn"><Cpu className="size-4" aria-hidden="true" />{tr('Install on ESP32')}</button>
    </esp-web-install-button>
  );
}

const KINDS = {
  wifi: { label: 'Collar with Wi-Fi', type: 'Collar with Wi-Fi', name: 'Wi-Fi collars', about: 'For animals that stay inside the farm Wi-Fi. No gateway needed.' },
  gateway: { label: 'Farm gateway', type: 'Farm gateway (Wi-Fi and LoRa)', name: 'Gateway', about: 'One for the farm. Receives the LoRa collars and sends their readings over Wi-Fi.' },
  lora: { label: 'Collar with LoRa', type: 'Collar with LoRa', about: 'For animals that graze outside the Wi-Fi range. Set up the gateway first.' },
};

/** Every key belongs to its own entry, so a key for a new device never stops the ones already in use. */
function KeyStep({ kind }) {
  const { can, demo, user } = useSession();
  const farms = useApi('/c/farms', { params: { limit: 1000 }, cols: ['farms'] });
  const gateways = useApi('/c/gateways', { params: { limit: 10000 }, cols: ['gateways'] });
  const [farmId, setFarmId] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  if (demo && user?.showcase) return <p>{tr('New device keys are issued by your Livestock Guardian installer.')}</p>;
  if (demo) return <p>{tr('The demo farm does not accept real devices. Connect your own Firebase first.')}</p>;
  if (!can('devices', 'w')) return <p>{tr('Ask the farm owner or manager for a device key.')}</p>;
  if (key) return (
    <div className="grid gap-3">
      <p><strong>{tr('Copy the key now.')}</strong>{' '}{kind === 'wifi' ? tr('It is shown only once. You can use it for every Wi-Fi collar you set up now.') : tr('It is shown only once.')}</p>
      <CopyBox label={tr('Device key')} value={key} />
    </div>
  );
  const list = farms.data?.rows || [];
  if (farms.data && !list.length) return <p>{tr('Add your farm first.')}{' '}<Link className="link" href="/farms">{tr('Farms')}</Link></p>;
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const taken = new Set((gateways.data?.rows || []).map((g) => g.name.toLowerCase()));
      let n = 1;
      while (taken.has(`${KINDS[kind].name} ${n}`.toLowerCase())) n++;
      const entry = await api.post('/c/gateways', { name: `${KINDS[kind].name} ${n}`, farmId: farmId || list[0].id });
      setKey((await api.post(`/gateways/${entry.id}/key`)).key);
    } catch (e) { setError(e); }
    setBusy(false);
  };
  return (
    <div className="grid gap-3">
      {list.length > 1 && (
        <Field label={tr('Farm')}>
          <select className="input" value={farmId || list[0].id} onChange={(e) => setFarmId(e.target.value)}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </Field>
      )}
      <ErrorNote error={error} />
      <div><button className="btn btn-go" disabled={busy || !farms.data || !gateways.data} onClick={create}>{tr('Create device key')}</button></div>
    </div>
  );
}

function Step({ n, title, children }) {
  return (
    <li className="grid grid-cols-[auto_1fr] gap-4">
      <span className="flex size-8 items-center justify-center rounded-full bg-tag font-semibold text-navy" aria-hidden="true">{n}</span>
      <div className="min-w-0"><h3 className="mb-2 text-lg">{title}</h3>{children}</div>
    </li>
  );
}

export function ConnectDevice() {
  const [kind, setKind] = useState('wifi');
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(serverUrl()), []);
  const col = kind === 'gateway' ? 'gateways' : 'sensors';
  const recent = useApi(`/c/${col}`, { params: { limit: 10000 }, cols: [col], refetchInterval: 10e3 });
  const seen = (recent.data?.rows || []).filter((d) => d.lastSeenAt).sort((a, b) => b.lastSeenAt - a.lastSeenAt).slice(0, 5);
  const needsKey = kind !== 'lora';
  const steps = [
    needsKey && [tr('Create a device key'), <KeyStep key={kind} kind={kind} />],
    [tr('New ESP32 only: install the program'), <div key="i" className="grid gap-3"><p>{tr('A blank ESP32 needs a USB cable this one time. After that everything is wireless.')}</p><InstallButton /></div>],
    [tr('Connect your phone to the device'), <p key="p">{tr('Switch the ESP32 on. On your phone, join the Wi-Fi network')} <strong>Livestock-XXXXXX</strong> {tr('with the password')} <code className="text-ink">{SETUP_PASSWORD}</code>. {tr('The setup page opens by itself. If it does not, open')} <code className="text-ink">http://192.168.4.1</code>.</p>],
    [tr('Fill in the setup page'), (
      <div key="f" className="grid gap-3">
        <ul className="grid list-disc gap-1.5 pl-5">
          <li>{tr('Device type')}: <strong>{KINDS[kind].type}</strong></li>
          {needsKey && <li>{tr('Your farm Wi-Fi name and password, and the device key')}</li>}
          {kind !== 'wifi' && <li>{tr('Farm radio password: your own text of 16 or more characters, the same on the gateway and every LoRa collar')}</li>}
          {kind !== 'gateway' && <li>{tr('Collar ID: different for each animal, for example LG-001')}</li>}
          <li>{tr('Press Save and connect')}</li>
        </ul>
        {needsKey && origin && origin !== BUILT_IN_SERVER && <CopyBox label={tr('Server address, to enter under Advanced')} value={origin} />}
        {needsKey && /localhost|127\.0\.0\.1/.test(origin) && <p className="rounded-xl bg-warn-pale p-3 text-warn">{tr("The ESP32 cannot reach \"localhost\". Use this computer's network address, for example http://192.168.1.20:3000, or your hosted address.")}</p>}
      </div>
    )],
    [tr('See it here'), (
      <div key="s">
        <p>{kind === 'gateway' ? tr('The gateway goes online within about two minutes.') : tr('The collar appears within about two minutes. Then choose its animal under Sensor nodes to start storing readings.')}</p>
        {seen.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line" aria-live="polite">
            {seen.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5">
                <strong className="text-navy">{d.nodeId || d.name}</strong>
                <span className="flex items-center gap-3"><Link2 online={d.online} /><span className="text-soft">{ago(d.lastSeenAt)}</span></span>
              </li>
            ))}
          </ul>
        )}
      </div>
    )],
  ].filter(Boolean);
  return (
    <Panel title={tr('Connect a device')}>
      <fieldset>
        <legend className="mb-2 font-semibold">{tr('What do you want to connect?')}</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {Object.entries(KINDS).map(([k, v]) => (
            <label key={k} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${k === kind ? 'border-field bg-mist' : 'border-line'}`}>
              <input type="radio" name="device-kind" className="mt-1" checked={k === kind} onChange={() => setKind(k)} />
              <span><strong className="block text-navy">{tr(v.label)}</strong><span className="text-soft">{tr(v.about)}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <ol className="mt-7 grid max-w-[760px] gap-7">{steps.map(([title, body], i) => <Step key={title} n={i + 1} title={title}>{body}</Step>)}</ol>
    </Panel>
  );
}
