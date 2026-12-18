'use client';
import { useState } from 'react';
import { REPORTS, REPORT_MODULE } from '@/shared/schema';
import { useApi } from '@/lib/api';
import { daysAgo, fmtDate, fmtNumber, todayLocal } from '@/lib/format';
import { useSession } from '@/components/providers';
import { EarTag, Empty, ErrorNote, Field, PageHead, Panel, Spinner, Table, cx } from '@/components/ui';
import { ExportMenu } from '@/components/collection';
import { tr } from '@/lib/i18n';

const show = (key, v) => {
  if (v === undefined || v === null || v === '') return '-';
  if (key === 'tag') return <EarTag>{v}</EarTag>;
  if (typeof v === 'number') return ['lat', 'lng'].includes(key) ? v : fmtNumber(v, 2);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return <span className="whitespace-nowrap">{fmtDate(v)}</span>;
  return tr(v);
};

export default function Reports() {
  const { farm, demo, can, user } = useSession();
  const [type, setType] = useState('farm');
  const [from, setFrom] = useState(() => daysAgo(29));
  const [to, setTo] = useState(todayLocal);
  const query = useApi(`/reports/${type}`, { params: { from, to, ...(farm && { farm }) }, enabled: Boolean(from && to), refetchInterval: false });
  const d = query.data;
  const title = `${REPORTS[type]} report`; // exports stay in English
  const period = `${fmtDate(from)} to ${fmtDate(to)}${demo && !user?.showcase ? ' (demo data)' : ''}`;
  return (
    <>
      <PageHead title={tr('Reports and analytics')} note={tr('Reports use the farm chosen at the top of the page.')} />
      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <nav aria-label={tr('Reports')} className="panel flex min-w-0 gap-1 self-start overflow-x-auto p-2 lg:grid">
          {Object.entries(REPORTS).filter(([k]) => can(REPORT_MODULE[k])).map(([k, l]) => (
            <button key={k} aria-current={type === k ? 'true' : undefined} onClick={() => setType(k)}
              className={cx('whitespace-nowrap rounded-xl px-3 py-2 text-left font-medium', type === k ? 'bg-navy text-white' : 'hover:bg-mist')}>{tr(l)}</button>
          ))}
        </nav>
        <Panel title={tr(REPORTS[type])} pad={false} className="min-w-0" action={d && <ExportMenu load={async () => ({ title, columns: d.columns, rows: d.rows, summary: d.summary, subtitle: period })} />}>
          <div className="flex flex-wrap items-end gap-4 border-b border-line p-4">
            <Field label={tr('From')}>{(id) => <input id={id} type="date" className="input" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />}</Field>
            <Field label={tr('To')}>{(id) => <input id={id} type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} />}</Field>
            {d?.summary?.map(([k, v]) => <div key={k} className="pb-1"><p className="text-sm text-soft">{tr(k)}</p><p className="font-cond text-xl font-semibold text-navy">{typeof v === 'number' ? fmtNumber(v) : v}</p></div>)}
          </div>
          {query.error ? <div className="p-4"><ErrorNote error={query.error} onRetry={query.refetch} /></div>
            : !d ? <Spinner />
              : !d.rows.length ? <Empty title={tr('Nothing in this period')}>{tr('Choose a longer date range or another farm.')}</Empty> : (
                <div className="overflow-auto sm:max-h-[68vh]">
                  <Table>
                    <thead className="sticky top-0"><tr>{d.columns.map((c) => <th key={c.key}>{tr(c.label)}</th>)}</tr></thead>
                    <tbody>{d.rows.slice(0, 300).map((r, i) => <tr key={i}>{d.columns.map((c) => <td key={c.key}>{show(c.key, r[c.key])}</td>)}</tr>)}</tbody>
                  </Table>
                  {d.rows.length > 300 && <p className="p-4 text-soft">{tr('Showing the first 300 of')}{' '}{fmtNumber(d.rows.length)}{' '}{tr('rows. Export to get all of them.')}</p>}
                </div>
              )}
        </Panel>
      </div>
    </>
  );
}
