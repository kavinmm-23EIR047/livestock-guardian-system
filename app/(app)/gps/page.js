'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SCHEMA } from '@/shared/schema';
import { api, useApi, useLookups } from '@/lib/api';
import { ago } from '@/lib/format';
import { useSession, useToast } from '@/components/providers';
import { Badge, Confirm, EarTag, Empty, ErrorNote, Field, PageHead, Panel, cx } from '@/components/ui';
import { FarmMap, MapKey } from '@/components/map';
import { tr } from '@/lib/i18n';

const KINDS = SCHEMA.geofences.fields.find((f) => f.name === 'kind').options;
const RANGES = [[0, 'Live position'], [6, 'Last 6 hours'], [24, 'Last 24 hours'], [72, 'Last 3 days'], [168, 'Last 7 days']];

function ZoneEditor({ points, setPoints, zone, onClose }) {
  const { farm } = useSession();
  const { lookups } = useLookups();
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState(null);
  const farms = lookups.farms || [];
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    const body = { ...Object.fromEntries(new FormData(e.target)), points };
    try {
      if (zone.id) await api.put(`/c/geofences/${zone.id}`, body);
      else await api.post('/c/geofences', body);
      await qc.invalidateQueries({ queryKey: ['/c/geofences'] });
      toast('Geofence saved');
      onClose();
    } catch (err) { setError(err); }
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-soft">{tr('Click the map to place each corner of the zone. At least three corners are needed.')}</p>
      <Field label={tr('Zone name')}>{(id) => <input id={id} name="name" className="input" defaultValue={zone.name} required maxLength={80} />}</Field>
      <Field label={tr('Zone type')} hint={tr('Leaving a farm boundary or entering a restricted zone raises an alert.')}>
        {(id) => <select id={id} name="kind" className="input" defaultValue={zone.kind || 'Farm boundary'}>{KINDS.map((o) => <option key={o} value={o}>{tr(o)}</option>)}</select>}
      </Field>
      <Field label={tr('Farm')}>
        {(id) => <select key={farms.length} id={id} name="farmId" className="input" required defaultValue={zone.farmId || farm || farms[0]?.id}>{farms.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>}
      </Field>
      <p className="font-semibold">{points.length}{' '}{tr('corners placed')}</p>
      <ErrorNote error={error} />
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-go" disabled={points.length < 3}>{tr('Save geofence')}</button>
        <button type="button" className="btn" disabled={!points.length} onClick={() => setPoints(points.slice(0, -1))}>{tr('Undo corner')}</button>
        <button type="button" className="btn" onClick={onClose}>{tr('Cancel')}</button>
      </div>
    </form>
  );
}

export default function Gps() {
  const { farm, can } = useSession();
  const { labelOf } = useLookups();
  const qc = useQueryClient();
  const params = farm ? { farm } : {};
  const live = useApi('/live', { params, cols: ['sensors', 'animals'] });
  const zones = useApi('/c/geofences', { params: { ...params, limit: 500 }, cols: ['geofences'] });
  const farms = useApi('/c/farms', { params: { limit: 500 }, cols: ['farms'] });
  const [selected, setSelected] = useState(null);
  const [hours, setHours] = useState(0);
  const [editing, setEditing] = useState(null);
  const [points, setPoints] = useState([]);
  const [removing, setRemoving] = useState(null);
  const [q, setQ] = useState('');
  const track = useApi(`/animals/${selected}/history`, { params: { hours }, cols: ['sensors'], enabled: Boolean(selected && hours) });

  const animals = live.data || [];
  const focus = animals.find((a) => a.id === selected);
  const tracking = Boolean(focus && hours);
  const rank = (a) => (a.missing ? 0 : a.sensor.outside ? 1 : a.sensor.fix ? 2 : 3);
  const list = animals.filter((a) => `${a.tag} ${a.name || ''}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => rank(a) - rank(b)).slice(0, 200);
  const edit = (zone) => { setEditing(zone); setPoints(zone.points || []); setSelected(null); setHours(0); };
  const stop = () => { setEditing(null); setPoints([]); };

  return (
    <>
      <PageHead title={tr('GPS tracking')}>{can('gps', 'w') && !editing && <button className="btn btn-go" onClick={() => edit({})}>{tr('Draw a geofence')}</button>}</PageHead>
      <ErrorNote error={live.error} onRetry={live.refetch} />
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Panel className="self-start">
          <FarmMap
            animals={tracking ? [] : animals}
            zones={(zones.data?.rows || []).filter((z) => z.id !== editing?.id)}
            farms={(farms.data?.rows || []).filter((f) => !farm || f.id === farm)}
            draft={editing ? points : null}
            onMapClick={editing ? (p) => setPoints((l) => [...l, p]) : undefined}
            focus={focus} onSelect={(a) => setSelected(a.id)} track={tracking ? track.data : null}
            height="max(420px, calc(100vh - 250px))" fitKey={`${farm}-${tracking ? `${selected}-${hours}` : ''}`}
          />
          <div className="mt-3"><MapKey /></div>
        </Panel>
        <div className="grid content-start gap-5">
          {editing && <Panel title={editing.id ? tr('Edit geofence') : tr('New geofence')}><ZoneEditor key={editing.id || 'new'} zone={editing} points={points} setPoints={setPoints} onClose={stop} /></Panel>}
          {focus && !editing && (
            <Panel title={tr('Selected animal')} action={<button className="link" onClick={() => { setSelected(null); setHours(0); }}>{tr('Close')}</button>}>
              <div className="flex items-center gap-2"><EarTag id={focus.id}>{focus.tag}</EarTag>{focus.name}</div>
              <p className="my-3">{focus.sensor.fix ? <>{tr('Last position')}{' '}{ago(focus.sensor.fix.ts)}: {focus.sensor.fix.lat}, {focus.sensor.fix.lng}</> : tr('No GPS position received yet.')}</p>
              <Field label={tr('Movement history')}>
                {(id) => <select id={id} className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>{RANGES.map(([h, l]) => <option key={h} value={h}>{tr(l)}</option>)}</select>}
              </Field>
              {tracking && track.data && !track.data.some((p) => p.lat !== undefined) && <p className="mt-2 text-soft">{tr('No GPS positions in this period.')}</p>}
            </Panel>
          )}
          <Panel title={`${tr('Cattle with GPS')} (${animals.filter((a) => a.sensor.fix).length})`} pad={false}>
            <div className="border-b border-line p-3"><input type="search" className="input" aria-label={tr('Find cattle')} placeholder={tr('Find cattle')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <ul className="max-h-80 divide-y divide-line overflow-auto">
              {list.map((a) => (
                <li key={a.id}>
                  <button className={cx('flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-mist', selected === a.id && 'bg-field-pale')} onClick={() => setSelected(a.id)}>
                    <EarTag>{a.tag}</EarTag><span className="flex-1 truncate">{a.name}</span>
                    {a.missing ? <Badge tone="bad">{tr('Missing')}</Badge> : a.sensor.outside ? <Badge tone="bad">{tr('Outside')}</Badge> : <span className="text-sm text-soft">{a.sensor.fix ? a.sensor.zone || ago(a.sensor.fix.ts) : tr('No GPS yet')}</span>}
                  </button>
                </li>
              ))}
              {live.data && !list.length && <li><Empty title={tr('No cattle to show')}>{tr('Fit a sensor node to an animal to see it here.')}</Empty></li>}
            </ul>
          </Panel>
          <Panel title={tr('Geofences')} pad={false}>
            <ul className="divide-y divide-line">
              {(zones.data?.rows || []).map((z) => (
                <li key={z.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="flex-1"><p className="font-semibold">{z.name}</p><p className="text-sm text-soft">{tr(z.kind)}{!farm && `, ${labelOf('farms', z.farmId)}`}</p></div>
                  {can('gps', 'w') && <button className="link" onClick={() => edit(z)}>{tr('Edit')}</button>}
                  {can('gps', 'd') && <button className="font-semibold text-danger underline underline-offset-2" onClick={() => setRemoving(z)}>{tr('Delete')}</button>}
                </li>
              ))}
              {zones.data && !zones.data.rows.length && <li><Empty title={tr('No geofences yet')}>{tr('Draw the farm boundary to get an alert when an animal leaves.')}</Empty></li>}
            </ul>
          </Panel>
        </div>
      </div>
      {removing && (
        <Confirm title={tr('Delete geofence')} action={tr('Delete geofence')} onClose={() => setRemoving(null)}
          onConfirm={async () => { await api.delete(`/c/geofences/${removing.id}`); qc.invalidateQueries({ queryKey: ['/c/geofences'] }); }}>
          <p><strong>{removing.name}</strong>{' '}{tr('will no longer raise alerts.')}</p>
        </Confirm>
      )}
    </>
  );
}
