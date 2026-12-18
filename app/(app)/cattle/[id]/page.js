'use client';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Camera, Pencil } from 'lucide-react';
import { DEFAULT_SETTINGS } from '@/shared/schema';
import { api, useApi, useLookups } from '@/lib/api';
import { age, ago, fmtDate, fmtNumber } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, Battery, EarTag, Load, Panel, Tabs, useAction } from '@/components/ui';
import { Collection, RecordForm } from '@/components/collection';
import { TrendChart } from '@/components/charts';
import { FarmMap } from '@/components/map';
import { LiveAnimal } from '@/components/live-animal';
import { CowExcelButton } from '@/components/cow-excel';
import { tr } from '@/lib/i18n';

async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('This file is not a photo.'); });
  const k = Math.min(1, 640 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

function Photo({ animal }) {
  const { can } = useSession();
  const [run, busy] = useAction();
  return (
    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-mist text-soft sm:w-64">
      {animal.photoAt ? <img src={`/api/animals/${animal.id}/photo?v=${animal.photoAt}`} alt={`${animal.tag} ${animal.name || ''}`} className="size-full object-cover" /> : tr('No photo yet')}
      {can('cattle', 'w') && (
        <label className="btn btn-small absolute bottom-2 right-2"><Camera className="size-4" />{busy ? tr('Saving') : tr('Photo')}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files[0]; if (f) run(async () => api.put(`/animals/${animal.id}/photo`, { image: await shrink(f) }), 'Photo saved'); }} />
        </label>
      )}
    </div>
  );
}

const RANGES = [[6, '6 hours'], [24, '24 hours'], [168, '7 days'], [720, '30 days']];

function Health({ animal }) {
  const { can } = useSession();
  const [hours, setHours] = useState(24);
  const query = useApi(`/animals/${animal.id}/history`, { params: { hours }, cols: ['sensors'] });
  const settings = useApi('/settings', { enabled: can('settings') });
  const zones = useApi('/c/geofences', { params: { farm: animal.farmId, limit: 100 }, cols: ['geofences'] });
  const t = settings.data?.thresholds || DEFAULT_SETTINGS.thresholds;
  if (!animal.sensor) return <Panel><p>{tr('No sensor node is fitted to this animal. Fit one in IoT device management to record temperature, heart rate and position.')}</p></Panel>;
  return (
    <div className="grid gap-5">
      <div className="-mb-5"><LiveAnimal animal={animal} limits={t} link={false} /></div>
      <div className="flex flex-wrap gap-2">{RANGES.map(([h, l]) => <button key={h} aria-pressed={hours === h} className={`btn btn-small ${hours === h ? 'border-navy bg-navy text-white hover:!bg-navy' : ''}`} onClick={() => setHours(h)}>{tr(l)}</button>)}</div>
      <Load query={query}>
        {(rows) => (
          <div className="grid gap-5 xl:grid-cols-2">
            <Panel title={tr('Body temperature')}><TrendChart data={rows} unit="°C" days={hours > 24} series={[{ key: 'bodyTemp', label: 'Body temperature' }]} limits={[{ value: t.bodyTempHigh, label: tr('Alert above {n} °C', { n: t.bodyTempHigh }) }]} /></Panel>
            <Panel title={tr('Heart rate')}><TrendChart data={rows} unit="BPM" days={hours > 24} series={[{ key: 'heartRate', label: 'Heart rate' }]} limits={[{ value: t.heartRateHigh, label: tr('Alert above {n} BPM', { n: t.heartRateHigh }) }]} /></Panel>
            <Panel title={tr('Movement')} className="xl:col-span-2"><FarmMap zones={zones.data?.rows || []} track={rows} height={380} fitKey={`${animal.id}-${hours}`} /></Panel>
          </div>
        )}
      </Load>
    </div>
  );
}

function Profile({ animal }) {
  const { labelOf } = useLookups();
  const { can, showcase } = useSession();
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('health');
  const [run] = useAction();
  const router = useRouter();
  const milk = useApi('/c/milk', { params: { animal: animal.id, limit: 30 }, cols: ['milk'], enabled: can('milk') });
  const s = animal.sensor;
  const settings = useApi('/settings', { enabled: can('settings') });
  const t = settings.data?.thresholds || DEFAULT_SETTINGS.thresholds;
  const vital = (label, v, unit, low, high) => {
    const off = v !== undefined && (v > high ? 'Above limit' : v < low ? 'Below limit' : '');
    return <div><p className="text-sm text-soft">{tr(label)}</p><p className={`font-cond text-[26px] font-semibold ${off ? 'text-danger' : 'text-navy'}`}>{v !== undefined ? `${v} ${unit}` : tr('No data')}</p>{off && <Badge tone="bad">{off}</Badge>}</div>;
  };
  const days = milk.data?.rows || [];
  const perDay = days.length ? days.reduce((n, m) => n + m.total, 0) / days.length : null;
  const facts = [
    ['Type and breed', [tr(animal.type), animal.breed].filter(Boolean).join(', ')], ['Gender', tr(animal.gender)], ['Age', age(animal.dob)], ['Date of birth', fmtDate(animal.dob)],
    ['Weight', animal.weight && `${fmtNumber(animal.weight)} kg`], ['Purchased', fmtDate(animal.purchaseDate)], ['Farm', labelOf('farms', animal.farmId)], ['Shed', labelOf('sheds', animal.shedId)],
    ['Cattle group', labelOf('groups', animal.groupId)], ['Lactation', [tr(animal.lactation), animal.lactationNo].filter(Boolean).join(', ')],
    ['Average milk', perDay !== null && tr('{n} L per day', { n: fmtNumber(perDay) })], ['Sensor and GPS device', s?.nodeId],
  ].filter(([, v]) => v);
  const own = { params: { animal: animal.id }, initial: { animalId: animal.id }, hide: ['animalId'], useFarm: false };
  return (
    <>
      <section className="panel mb-5 flex flex-wrap gap-6 p-5">
        <Photo animal={animal} />
        <div className="min-w-64 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1><EarTag big>{animal.tag}</EarTag></h1>
            {animal.name && <p className="font-cond text-[26px] font-semibold text-navy">{animal.name}</p>}
            <Badge>{animal.healthStatus}</Badge>
            {animal.status !== 'Active' && <Badge tone="none">{animal.status}</Badge>}
            {animal.missing && <Badge tone="bad">{tr('Missing')}</Badge>}
            <div className="ml-auto flex gap-2">
              {animal.missing && can('alerts', 'w') && <button className="btn btn-go" onClick={() => run(() => api.post(`/animals/${animal.id}/found`), 'Marked as found')}>{tr('Mark as found')}</button>}
              <CowExcelButton animal={animal} />
              {can('cattle', 'w') && <button className="btn" onClick={() => setEditing(true)}><Pencil className="size-4" />{tr('Edit')}</button>}
            </div>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3 xl:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{tr(k)}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
          {animal.notes && <p className="mt-4 max-w-[75ch] whitespace-pre-line text-soft">{animal.notes}</p>}
        </div>
        {s && (
          <div className="grid w-full grid-cols-2 gap-x-8 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
            {vital('Body temperature', s.last?.bodyTemp, '°C', t.bodyTempLow, t.bodyTempHigh)}
            {vital('Heart rate', s.last?.heartRate, 'BPM', t.heartRateLow, t.heartRateHigh)}
            <div><p className="text-sm text-soft">{tr('Node battery')}</p><p className="mt-1"><Battery value={s.last?.battery} /></p></div>
            <div><p className="text-sm text-soft">{tr('Last contact')}</p><p className="mt-1">{ago(s.lastSeenAt)} <Badge>{s.online ? tr('Online') : tr('Offline')}</Badge> {s.last?.sim && !showcase && <Badge>{tr('Simulated')}</Badge>}</p></div>
          </div>
        )}
      </section>
      <Tabs value={tab} onChange={setTab} tabs={[['health', 'Health and movement'], can('vet') && ['medical', 'Medical history'], can('vaccination') && ['vaccination', 'Vaccination'], can('milk') && ['milk', 'Milk'], can('alerts') && ['alerts', 'Alerts']]} />
      {tab === 'health' && <Health animal={animal} />}
      {tab === 'medical' && <Collection {...own} name="medicalRecords" />}
      {tab === 'vaccination' && <Collection {...own} name="vaccinations" />}
      {tab === 'milk' && <Collection {...own} name="milk" />}
      {tab === 'alerts' && <Collection {...own} name="alerts" />}
      {editing && <RecordForm name="animals" row={animal} onClose={() => setEditing(false)} onDone={() => router.refresh()} />}
    </>
  );
}

export default function AnimalPage() {
  const { id } = useParams();
  const query = useApi(`/c/animals/${id}`, { cols: ['animals', 'sensors'] });
  return <Load query={query}>{(a) => <Profile key={a.id} animal={a} />}</Load>;
}
