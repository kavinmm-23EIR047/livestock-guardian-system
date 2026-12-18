'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import { api, useApi } from '@/lib/api';
import { ago, fmtNumber } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, Battery, ErrorNote, Link2, Modal, PageHead, Panel } from '@/components/ui';
import { Collection } from '@/components/collection';
import { Tabbed } from '@/components/tabbed';
import { ConnectDevice, CopyBox, serverUrl } from '@/components/connect-device';
import { HardwarePdfButton } from '@/components/hardware-guide';
import { tr } from '@/lib/i18n';

function KeyDialog({ gateway, onClose }) {
  const [key, setKey] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const origin = serverUrl();
  const create = async () => {
    setBusy(true);
    setError(null);
    try { setKey((await api.post(`/gateways/${gateway.id}/key`)).key); } catch (e) { setError(e); setBusy(false); }
  };
  return (
    <Modal title={`Device key for ${gateway.name}`} onClose={onClose}>
      {!key ? (
        <>
          <p>{tr('The gateway uses this key to send readings to your farm.')}{' '}{gateway.keyHint && <strong>{tr('Creating a new key stops the current one (ending in')}{' '}{gateway.keyHint}{tr(') immediately.')}</strong>}</p>
          <div className="mt-4"><ErrorNote error={error} /></div>
          <button className="btn btn-go mt-4" disabled={busy} onClick={create}>{gateway.keyHint ? tr('Replace device key') : tr('Create device key')}</button>
        </>
      ) : (
        <div className="grid gap-4">
          <p><strong>{tr('Copy the key now.')}</strong>{' '}{tr('It is shown only once. Hold the BOOT button of the device for 5 seconds and enter it on the setup page.')}</p>
          <CopyBox label={tr('Device key')} value={key} />
          <CopyBox label={tr('Server address')} value={origin} />
          {/localhost|127\.0\.0\.1/.test(origin) && <p className="rounded-xl bg-warn-pale p-3 text-warn">{tr("The ESP32 cannot reach \"localhost\". Use this computer's network address, for example http://192.168.1.20:3000, or your hosted address.")}</p>}
          <button className="btn btn-go" onClick={onClose}>{tr('Done')}</button>
        </div>
      )}
    </Modal>
  );
}

function Guide() {
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(serverUrl()), []);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="panel flex flex-wrap items-center justify-between gap-4 p-5 xl:col-span-2">
        <div><h2 className="text-lg">{tr('Hardware connection guide')}</h2><p className="mt-1 text-soft">{tr('Parts, wiring diagrams, settings and fault finding.')}</p></div>
        <div className="flex flex-wrap gap-2"><Link className="btn" href="/hardware" target="_blank">{tr('See wiring and setup')}</Link><HardwarePdfButton /></div>
      </div>
      <div className="xl:col-span-2"><ConnectDevice /></div>
      <Panel title={tr('Data format for other gateways')}>
        <p className="mb-3">{tr('To test without hardware, run')}{' '}<code className="text-ink">{tr('npm run simulate -- --key YOUR_KEY')}</code>{tr('. Those readings are labelled Simulated.')}</p>
        <p className="mb-3">{tr('Send up to 200 readings per request. Leave out any value the sensor could not measure.')}{' '}<code>{tr('ts')}</code>{' '}{tr('is optional and may be in the past after an outage.')}</p>
        <pre className="overflow-x-auto rounded-xl bg-navy p-4 text-sm text-white">{`POST ${origin}/api/ingest
X-Device-Key: lgs_...
Content-Type: application/json

{
  "readings": [{
    "node": "LG-001",
    "ts": 1767225600,
    "bodyTemp": 38.6,
    "ambientTemp": 29.4,
    "humidity": 62,
    "heartRate": 64,
    "lat": 10.7321,
    "lng": 77.0182,
    "battery": 87,
    "rssi": -78
  }]
}`}</pre>
      </Panel>
    </div>
  );
}

const connection = (d, sim) => (d.lastSeenAt ? <span className="whitespace-nowrap"><Link2 online={d.online} /> {sim && <Badge>{tr('Simulated')}</Badge>}</span> : <span className="text-soft">{tr('Never connected')}</span>);

export default function Devices() {
  const { can, demo, showcase } = useSession();
  const [keyFor, setKeyFor] = useState(null);
  const sensors = useApi('/c/sensors', { params: { limit: 10000 }, cols: ['sensors'] });
  const loose = (sensors.data?.rows || []).filter((s) => !s.animalId && s.lastSeenAt);
  return (
    <>
      <PageHead title={tr('IoT device management')} />
      {loose.length > 0 && (
        <div className="mb-4 rounded-xl border border-tag-edge bg-warn-pale p-3 text-warn">
          <strong>{loose.length === 1 ? tr('1 new node is') : `${loose.length} new nodes are`}{' '}{tr('sending data but not fitted to an animal:')}</strong> {loose.slice(0, 8).map((s) => s.nodeId).join(', ')}{tr('. Edit the node and choose its animal to start storing readings.')}
        </div>
      )}
      <Tabbed tabs={[
        ['sensors', 'Sensor nodes', () => (
          <Collection name="sensors" empty="Nodes appear here by themselves as soon as they are connected." extra={[
            { label: 'Connection', render: (s) => connection(s, s.last?.sim && !showcase) },
            { label: 'Battery', render: (s) => <Battery value={s.last?.battery} /> },
            { label: 'Signal', render: (s) => (s.last?.rssi !== undefined ? <span className="whitespace-nowrap">{s.last.rssi}{' '}{tr('dBm')}</span> : '-') },
            { label: 'Last contact', render: (s) => <span className="whitespace-nowrap">{ago(s.lastSeenAt)}</span> },
            { label: 'Faults', render: (s) => (s.faults ? <span className="text-danger">{s.faults.join(', ')}</span> : tr('None')) },
          ]} />
        )],
        ['gateways', 'Gateways and keys', () => (
          <Collection name="gateways" empty={<>{tr('Device keys of your gateway and Wi-Fi collars are listed here. Start with')}{' '}<Link className="link" href="/devices?tab=guide">{tr('Connect a device')}</Link>.</>}
            extra={[
              { label: 'Connection', render: (g) => connection(g, g.simulated && !showcase) },
              { label: 'Last contact', render: (g) => <span className="whitespace-nowrap">{ago(g.lastSeenAt)}</span> },
              { label: 'Wi-Fi', render: (g) => (g.wifiRssi !== undefined ? `${g.wifiRssi} dBm` : '-') },
              { label: 'Waiting to send', render: (g) => fmtNumber(g.buffered || 0) },
              { label: 'Device key', render: (g) => (g.keyHint ? <span className="whitespace-nowrap">{tr('Ends in')}{' '}{g.keyHint}</span> : <span className="text-soft">{tr('Not created')}</span>) },
            ]}
            actions={can('devices', 'w') && !demo ? (g) => <button className="btn btn-small" onClick={() => setKeyFor(g)}><KeyRound className="size-4" />{g.keyHint ? tr('Replace key') : tr('Create key')}</button> : undefined} />
        )],
        ['guide', 'Connect a device', () => <Guide />],
      ]} />
      {keyFor && <KeyDialog gateway={keyFor} onClose={() => setKeyFor(null)} />}
    </>
  );
}
