'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useApi } from '@/lib/api';
import { ago } from '@/lib/format';
import { DEFAULT_SETTINGS } from '@/shared/schema';
import { useSession } from '@/components/providers';
import { Badge, Battery, EarTag, Empty, Link2, Load, PageHead, Table, cx } from '@/components/ui';
import { checkReading, LiveAnimal, Pulse } from '@/components/live-animal';
import { tr } from '@/lib/i18n';

const PER_PAGE = 100;

export default function Monitoring() {
  const { farm, can, showcase } = useSession();
  const [show, setShow] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PER_PAGE);
  const first = useRef(null), top = useRef(null);
  const [picked, setPicked] = useState(null);
  const query = useApi('/live', { params: farm ? { farm } : {}, cols: ['sensors', 'animals'] });
  const settings = useApi('/settings', { enabled: can('settings') });
  const t = settings.data?.thresholds || DEFAULT_SETTINGS.thresholds;
  const check = (a) => {
    const { temp, heart } = checkReading(a.sensor.last, t);
    return { temp, heart, any: temp || heart || a.missing || a.sensor.outside || Boolean(a.sensor.faults) };
  };
  return (
    <>
      <PageHead title={tr('Live health monitoring')} note={tr('Limits in use: body temperature {a} to {b} °C, heart rate {c} to {d} BPM.', { a: t.bodyTempLow, b: t.bodyTempHigh, c: t.heartRateLow, d: t.heartRateHigh })} />
      <Load query={query}>
        {(all) => {
          const groups = { all: () => true, attention: (a) => check(a).any, offline: (a) => !a.sensor.online };
          const rows = all.filter((a) => groups[show](a) && `${a.tag} ${a.name || ''} ${a.sensor.nodeId}`.toLowerCase().includes(q.toLowerCase()));
          // Starts with an animal that needs attention, and stays on it until another one is chosen.
          const focus = all.find((a) => a.id === (picked || first.current)) || all.find((a) => a.sensor.online && check(a).any) || all.find((a) => a.sensor.online) || all[0];
          first.current = focus?.id;
          const pick = (id) => { setPicked(id); top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
          return (
            <>
            <div ref={top} className="scroll-mt-20">{focus && <LiveAnimal key={focus.id} animal={focus} limits={t} />}</div>
            <div className="panel">
              <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
                <div className="seg">{[['all', 'All'], ['attention', 'Needs attention'], ['offline', 'Offline']].map(([k, l]) => (
                  <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{tr(l)} ({all.filter(groups[k]).length})</button>
                ))}</div>
                <input type="search" className="input sm:ml-auto sm:w-64" aria-label={tr('Search cattle or node')} placeholder={tr('Search cattle or node')} value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              {!all.length ? <Empty title={tr('No sensors are fitted yet')}>{tr('Add a gateway and fit sensor nodes to your cattle in')}{' '}<Link className="link" href="/devices">{tr('IoT device management')}</Link>.</Empty> : !rows.length ? <Empty title={tr('Nothing here')}>{show === 'attention' ? tr('Every animal is within its limits.') : tr('Change the filter or search.')}</Empty> : (
                <div className="overflow-x-auto">
                  <Table>
                    <thead><tr><th>{tr('Cattle')}</th><th>{tr('Body temperature')}</th><th>{tr('Heart rate')}</th><th>{tr('Ambient')}</th><th>{tr('Location')}</th><th>{tr('Battery')}</th><th>{tr('Connection')}</th><th>{tr('Last contact')}</th></tr></thead>
                    <tbody>
                      {rows.slice(0, limit).map((a) => {
                        const c = check(a), r = a.sensor.last || {}, s = a.sensor;
                        const num = (v, unit, bad) => (v === undefined ? <span className="text-soft">{tr('No data')}</span> : <span className={cx('whitespace-nowrap rounded-full px-2 py-0.5 font-cond text-[15px] font-semibold', bad ? 'bg-danger-pale text-danger' : s.online ? 'text-navy' : 'text-soft')}>{v} {unit}{bad && <span className="sr-only">{' '}{tr('outside limits')}</span>}</span>);
                        return (
                          <tr key={a.id} className={cx('go', a.id === focus.id && 'bg-field-pale/60')} onClick={() => pick(a.id)}>
                            <td><div className="flex items-center gap-2"><EarTag id={a.id}>{a.tag}</EarTag><span>{a.name}</span></div></td>
                            <td>{num(r.bodyTemp, '°C', c.temp)}</td>
                            <td><div className="flex items-center gap-1"><button className="rounded-full p-1" aria-label={`${tr('Show in live view')}: ${a.tag}`} title={tr('Show in live view')} onClick={(e) => { e.stopPropagation(); pick(a.id); }}><Pulse bpm={r.heartRate} online={s.online} bad={c.heart} /></button>{num(r.heartRate, 'BPM', c.heart)}</div></td>
                            <td className="whitespace-nowrap">{r.ambientTemp !== undefined ? `${r.ambientTemp} °C${r.humidity !== undefined ? `, ${r.humidity}%` : ''}` : '-'}</td>
                            <td>{a.missing ? <Badge tone="bad">{tr('Missing')}</Badge> : s.outside ? <Badge tone="bad">{tr('Outside boundary')}</Badge> : s.fix ? s.zone || tr('Inside farm') : <span className="text-soft">{tr('No GPS yet')}</span>}</td>
                            <td><Battery value={r.battery} /></td>
                            <td><Link2 online={s.online} /> {r.sim && !showcase && <Badge>{tr('Simulated')}</Badge>}{s.faults && <p className="text-sm text-danger">{s.faults.join(', ')}</p>}</td>
                            <td className="whitespace-nowrap text-soft"><span key={s.lastSeenAt} className="arrived rounded-full px-2 py-0.5">{ago(s.lastSeenAt)}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                  {rows.length > limit && <div className="p-3 text-center"><button className="btn" onClick={() => setLimit(limit + PER_PAGE)}>{tr('Show more ({n} left)', { n: rows.length - limit })}</button></div>}
                </div>
              )}
            </div>
            </>
          );
        }}
      </Load>
    </>
  );
}
