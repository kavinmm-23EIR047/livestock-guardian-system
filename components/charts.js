'use client';
// Palette checked for colour-blind separation and contrast on white: green, blue, amber (fixed order).
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtHour, fmtNumber, fmtShortDate, fmtTime } from '@/lib/format';
import { locale, tr } from '@/lib/i18n';

const C = { green: '#1E7F4F', blue: '#2F6FD0', amber: '#C77700', grid: '#E4EAF0', text: '#52637A', danger: '#B42318' };
const axis = { stroke: C.grid, tick: { fill: C.text, fontSize: 13 }, tickLine: false };
const grid = <CartesianGrid stroke={C.grid} vertical={false} />;
const legend = <Legend itemSorter={null} iconType="plainline" wrapperStyle={{ fontSize: 14 }} formatter={(v) => <span style={{ color: '#14233A' }}>{v}</span>} />;

function Tip({ active, payload, label, title, unit }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-md">
      <p className="mb-1 text-soft">{title(label)}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2"><span className="h-0.5 w-3" style={{ background: p.color }} />{p.name}: <strong>{fmtNumber(p.value)} {unit}</strong></p>
      ))}
    </div>
  );
}

/** Lines over time. series: [{ key, label }]. limits: [{ value, label }] drawn as dashed thresholds. */
export function TrendChart({ data, x = 'ts', series, unit, limits = [], height = 240, days = false }) {
  const colors = [C.green, C.amber, C.blue];
  const values = [...data.flatMap((d) => series.map((s) => d[s.key])), ...limits.map((l) => l.value)].filter((v) => v !== undefined && v !== null);
  if (values.length <= limits.length) return <p className="flex items-center justify-center text-soft" style={{ height }}>{tr('No readings in this period.')}</p>;
  const min = Math.min(...values), max = Math.max(...values);
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => (max - min) / s <= 4.5) || 200;
  const first = Math.floor(min / step) * step, last = Math.ceil((max + step * 0.1) / step) * step;
  const ticks = Array.from({ length: Math.round((last - first) / step) + 1 }, (_, i) => first + i * step);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        {grid}
        <XAxis {...axis} dataKey={x} type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={days ? (t) => new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : fmtHour} minTickGap={48} />
        <YAxis {...axis} domain={[first, last]} ticks={ticks} width={48} tickFormatter={(v) => fmtNumber(v)} />
        <Tooltip content={<Tip title={fmtTime} unit={unit} />} />
        {series.length > 1 && legend}
        {limits.map((l) => <ReferenceLine key={l.label} y={l.value} stroke={C.danger} strokeDasharray="5 4" label={{ value: l.label, position: 'insideTopRight', fill: C.danger, fontSize: 12 }} />)}
        {series.map((s, i) => <Line key={s.key} dataKey={s.key} name={tr(s.label)} stroke={colors[i]} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} connectNulls />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function MilkChart({ data, height = 240 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barCategoryGap="28%">
        {grid}
        <XAxis {...axis} dataKey="date" tickFormatter={fmtShortDate} minTickGap={36} />
        <YAxis {...axis} width={62} tickFormatter={(v) => fmtNumber(v, 0)} />
        <Tooltip cursor={{ fill: '#F1F4F7' }} content={<Tip title={fmtShortDate} unit="L" />} />
        {legend}
        <Bar dataKey="morning" name={tr('Morning')} stackId="m" fill={C.green} stroke="#fff" strokeWidth={1} maxBarSize={22} isAnimationActive={false} />
        <Bar dataKey="evening" name={tr('Evening')} stackId="m" fill={C.blue} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** One series of bars. With `rows`, bars run sideways and carry their own labels. */
export function BarList({ data, x, y, unit, rows, height = 240, name }) {
  return (
    <ResponsiveContainer width="100%" height={rows ? Math.max(120, data.length * 34) : height}>
      <BarChart data={data} layout={rows ? 'vertical' : 'horizontal'} margin={{ top: 8, right: rows ? 56 : 8, left: rows ? 4 : -8, bottom: 0 }} barCategoryGap="30%">
        {!rows && grid}
        {rows ? <XAxis type="number" hide /> : <XAxis {...axis} dataKey={x} />}
        {rows ? <YAxis {...axis} type="category" dataKey={x} width={72} axisLine={false} interval={0} /> : <YAxis {...axis} width={62} tickFormatter={(v) => fmtNumber(v, 0)} />}
        <Tooltip cursor={{ fill: '#F1F4F7' }} content={<Tip title={(l) => l} unit={unit} />} />
        <Bar dataKey={y} name={tr(name)} fill={C.green} radius={rows ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={rows ? 16 : 36} isAnimationActive={false} label={rows ? { position: 'right', fill: '#14233A', fontSize: 13, formatter: (v) => `${fmtNumber(v)} ${unit}` } : undefined} />
      </BarChart>
    </ResponsiveContainer>
  );
}
