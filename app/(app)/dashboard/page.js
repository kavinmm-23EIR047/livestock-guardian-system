'use client';
import Link from 'next/link';
import { useApi } from '@/lib/api';
import { ago, fmtNumber } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, Empty, Load, PageHead, Panel, Table, cx } from '@/components/ui';
import { MilkChart, TrendChart } from '@/components/charts';
import { FarmMap, MapKey } from '@/components/map';
import { DEFAULT_SETTINGS } from '@/shared/schema';
import { tr, trMessage } from '@/lib/i18n';

const STATE = {
  missing: ['Missing', 'bg-danger border-danger'],
  sick: ['Sick', 'bg-[#C77700] border-[#C77700]'],
  watch: ['Under observation', 'bg-white border-[#C77700]'],
  healthy: ['Healthy', 'bg-field border-field'],
};
const stateOf = (a) => (a.missing ? 'missing' : a.healthStatus === 'Sick' ? 'sick' : a.healthStatus === 'Under observation' ? 'watch' : 'healthy');
const ORDER = Object.keys(STATE);

/** The whole herd at a glance: one mark per animal, worst first. */
function HerdBoard({ counts, farm }) {
  const { data } = useApi('/c/animals', { params: { f_status: 'Active', limit: 2000, ...(farm && { farm }) }, cols: ['animals'] });
  const rows = [...(data?.rows || [])].sort((a, b) => ORDER.indexOf(stateOf(a)) - ORDER.indexOf(stateOf(b)));
  const stats = [['healthy', counts.healthy], ['watch', counts.observation], ['sick', counts.sick], ['missing', counts.missing]];
  return (
    <section className="panel grid gap-6 p-5 lg:grid-cols-[auto_1fr]">
      <div>
        <p className="font-cond text-6xl font-semibold leading-none text-navy">{fmtNumber(counts.total)}</p>
        <p className="mt-1.5 text-base text-soft">{tr('cattle in the herd')}</p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-1">
          {stats.map(([k, n]) => (
            <div key={k} className="flex items-center gap-2 sm:gap-3">
              <span className={cx('size-3 rounded-full border-2', STATE[k][1])} />
              <dt className="flex-1 sm:w-40 sm:flex-none">{tr(STATE[k][0])}</dt>
              <dd className="font-cond text-xl font-semibold text-navy">{fmtNumber(n)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex flex-wrap content-start gap-1.5" aria-label={tr('One mark per animal')}>
        {rows.map((a) => (
          <Link key={a.id} href={`/cattle/${a.id}`} title={`${a.tag} ${a.name || ''}: ${tr(STATE[stateOf(a)][0])}`} aria-label={`${a.tag}, ${tr(STATE[stateOf(a)][0])}`}
            className={cx(rows.length > 120 ? 'rounded-sm' : 'rounded-lg', 'border-2 hover:outline hover:outline-2 hover:outline-navy', rows.length > 400 ? 'size-3' : rows.length > 120 ? 'size-5' : 'size-6 sm:size-8', STATE[stateOf(a)][1])} />
        ))}
        {data && !rows.length && <Empty title={tr('Add your first animal')}><Link className="link" href="/farms">{tr('Create a farm')}</Link>{tr(', then add cattle one by one or import a spreadsheet in')}{' '}<Link className="link" href="/cattle">{tr('Cattle management')}</Link>.</Empty>}
      </div>
    </section>
  );
}

export default function Dashboard() {
  const { farm, can } = useSession();
  const query = useApi('/dashboard', { params: farm ? { farm } : {}, cols: ['animals', 'sensors', 'gateways', 'alerts', 'milk', 'vaccinations', 'farms', 'herdHourly'] });
  const live = useApi('/live', { params: farm ? { farm } : {}, cols: ['sensors', 'animals'] });
  const zones = useApi('/c/geofences', { params: { limit: 500, ...(farm && { farm }) }, cols: ['geofences'] });
  const settings = useApi('/settings', { enabled: can('settings') });
  const limits = settings.data?.thresholds || DEFAULT_SETTINGS.thresholds;

  return (
    <>
      <PageHead title={tr('Dashboard')} />
      <Load query={query}>
        {(d) => {
          const c = d.counts;
          const facts = [
            ['Milk today', `${fmtNumber(c.milkToday)} L`, tr('Yesterday {n} L', { n: fmtNumber(c.milkYesterday) }), '/milk'],
            ['Open alerts', fmtNumber(c.alerts), c.critical ? tr('{n} critical', { n: c.critical }) : tr('None critical'), '/alerts', c.critical > 0],
            ['Devices online', fmtNumber(c.devicesOnline), tr('{n} offline', { n: fmtNumber(c.devicesOffline) }), '/devices', c.devicesOffline > 0],
            ['Vaccinations due', fmtNumber(c.vaccinationsDue), tr('Within {n} days or overdue', { n: limits.dueSoonDays }), '/vaccination'],
            ['Farm locations', fmtNumber(c.farms), tr('View farms and sheds'), '/farms'],
          ];
          return (
            <div className="grid gap-5">
              <HerdBoard counts={c} farm={farm} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5 xl:grid-cols-5">
                {facts.map(([label, value, sub, href, bad]) => (
                  <Link key={label} href={href} className="panel p-4 hover:border-navy-3 md:px-5 max-md:last:col-span-2">
                    <p className="text-soft">{tr(label)}</p>
                    <p className="my-1 font-cond text-[26px] font-semibold leading-tight text-navy">{value}</p>
                    <p className={cx('text-sm', bad ? 'font-semibold text-danger' : 'text-soft')}>{sub}</p>
                  </Link>
                ))}
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                <Panel title={tr('Herd body temperature, last 24 hours')}>
                  <TrendChart data={d.herd} x="hour" unit="°C" series={[{ key: 'tempAvg', label: 'Herd average' }, { key: 'tempMax', label: 'Highest animal' }]} limits={[{ value: limits.bodyTempHigh, label: tr('Alert above {n} °C', { n: limits.bodyTempHigh }) }]} />
                </Panel>
                <Panel title={tr('Herd heart rate, last 24 hours')}>
                  <TrendChart data={d.herd} x="hour" unit="BPM" series={[{ key: 'heartAvg', label: 'Herd average' }, { key: 'heartMax', label: 'Highest animal' }]} limits={[{ value: limits.heartRateHigh, label: tr('Alert above {n} BPM', { n: limits.heartRateHigh }) }]} />
                </Panel>
              </div>
              <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
                <Panel title={tr('Cattle locations')} action={<Link className="link" href="/gps">{tr('Open GPS tracking')}</Link>}>
                  <FarmMap animals={live.data || []} zones={zones.data?.rows || []} height={380} fitKey={farm} />
                  <div className="mt-3"><MapKey /></div>
                </Panel>
                <Panel title={tr('Recent alerts')} pad={false} action={<Link className="link" href="/alerts">{tr('All alerts')}</Link>}>
                  {d.alerts.length ? (
                    <ul className="divide-y divide-line">
                      {d.alerts.map((a) => (
                        <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                          <span className="w-20 shrink-0"><Badge>{a.priority}</Badge></span>
                          <div className="min-w-0"><p>{trMessage(a.message)}</p><p className="text-sm text-soft">{tr(a.type)}, {ago(a.createdAt)}</p></div>
                        </li>
                      ))}
                    </ul>
                  ) : <Empty title={tr('No open alerts')}>{tr('New alerts appear here as soon as a reading crosses a limit.')}</Empty>}
                </Panel>
              </div>
              <div className="grid gap-5 xl:grid-cols-2">
                <Panel title={tr('Milk per day, last 30 days')}><MilkChart data={d.milk} /></Panel>
                <Panel title={tr('Farm performance')} pad={false}>
                  <div className="overflow-x-auto">
                    <Table>
                      <thead><tr><th>{tr('Farm')}</th><th>{tr('Cattle')}</th><th>{tr('Healthy')}</th><th>{tr('Milk, 30 days')}</th><th>{tr('Open alerts')}</th></tr></thead>
                      <tbody>{d.farms.map((f) => <tr key={f.id}><td className="font-semibold">{f.name}</td><td>{fmtNumber(f.cattle)}</td><td>{f.healthyPct === null ? '-' : `${f.healthyPct}%`}</td><td className="whitespace-nowrap">{fmtNumber(f.milk30)} L</td><td>{fmtNumber(f.openAlerts)}</td></tr>)}</tbody>
                    </Table>
                  </div>
                </Panel>
              </div>
              {d.activity && (
                <Panel title={tr('Recent activity')} pad={false} action={<Link className="link" href="/settings?tab=activity">{tr('Full log')}</Link>}>
                  {!d.activity.length && <Empty title={tr('No activity yet')}>{tr('Changes made by your team are listed here.')}</Empty>}
                  <ul className="divide-y divide-line">
                    {d.activity.map((a) => <li key={a.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-2.5"><span><strong>{a.userName}</strong> {a.action.toLowerCase()}{a.detail && `: ${a.detail}`}</span><span className="text-soft">{ago(a.at)}</span></li>)}
                  </ul>
                </Panel>
              )}
            </div>
          );
        }}
      </Load>
    </>
  );
}
