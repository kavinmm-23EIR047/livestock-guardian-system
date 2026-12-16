'use client';
import Link from 'next/link';
import { useApi } from '@/lib/api';
import { fmtMoney, fmtNumber } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Empty, Load, PageHead, Panel } from '@/components/ui';
import { Collection } from '@/components/collection';
import { BarList, MilkChart } from '@/components/charts';
import { Tabbed } from '@/components/tabbed';
import { tr } from '@/lib/i18n';

function Overview() {
  const { farm } = useSession();
  const query = useApi('/milk/summary', { params: farm ? { farm } : {}, cols: ['milk', 'milkSales'] });
  return (
    <Load query={query}>
      {(d) => {
        const change = d.lastWeek ? Math.round(((d.week - d.lastWeek) / d.lastWeek) * 100) : null;
        const facts = [
          ['Last 7 days', `${fmtNumber(d.week)} L`, change === null ? tr('No earlier week to compare') : tr(change < 0 ? '{n}% less than the week before' : '{n}% more than the week before', { n: Math.abs(change) })],
          ['Last 30 days', `${fmtNumber(d.month)} L`, d.fat ? tr('Average fat {n}%', { n: d.fat }) : tr('No fat tests recorded')],
          ['Milk sales, 30 days', fmtMoney(d.revenue), tr('{n} payment pending', { n: fmtMoney(d.pending) })],
        ];
        return (
          <div className="grid gap-5">
            <div className="panel grid divide-line md:grid-cols-3 md:divide-x">
              {facts.map(([l, v, s]) => <div key={l} className="p-4"><p className="text-soft">{tr(l)}</p><p className="my-1 font-cond text-[26px] leading-tight font-semibold text-navy">{v}</p><p className="text-sm text-soft">{s}</p></div>)}
            </div>
            <Panel title={tr('Milk per day, last 30 days')}><MilkChart data={d.daily} height={280} /></Panel>
            <div className="grid gap-5 xl:grid-cols-2">
              <Panel title={tr('Milk per month')}>{d.monthly.length ? <BarList data={d.monthly} x="month" y="litres" unit="L" name="Milk" /> : <Empty title={tr('No milk records yet')}><Link className="link" href="/milk?tab=records">{tr('Add the first record')}</Link></Empty>}</Panel>
              <Panel title={tr('Best producers, average per day')}>{d.top.length ? <BarList rows data={d.top} x="tag" y="perDay" unit="L" name="Per day" /> : <Empty title={tr('No milk records yet')}>{tr('Daily averages appear after the first records.')}</Empty>}</Panel>
            </div>
          </div>
        );
      }}
    </Load>
  );
}

export default function MilkPage() {
  return (
    <>
      <PageHead title={tr('Milk production')} />
      <Tabbed tabs={[
        ['overview', 'Overview', () => <Overview />],
        ['records', 'Milk records', () => <Collection name="milk" extra={[{ label: 'Total', render: (m) => <strong className="whitespace-nowrap">{fmtNumber(m.total)} L</strong> }]} />],
        ['sales', 'Milk sales', () => <Collection name="milkSales" />],
      ]} />
    </>
  );
}
