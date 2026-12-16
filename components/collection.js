'use client';
// One table and one form for every farm collection, driven by shared/schema.js.
import { useDeferredValue, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { SCHEMA } from '@/shared/schema';
import { api, useApi, useLookups } from '@/lib/api';
import { fmtDate, fmtNumber, fmtTime, todayLocal } from '@/lib/format';
import { toCsv, toExcel, toPdf } from '@/lib/export';
import { useSession, useToast } from './providers';
import { Badge, Confirm, EarTag, Empty, ErrorNote, Field, Modal, Picker, Spinner, Table, cx, useAction } from './ui';
import { tr, trMessage } from '@/lib/i18n';

const refCols = (schema) => schema.fields.filter((f) => f.type === 'ref').map((f) => f.ref);

// Names used inside sentences. English needs a small first letter there, other languages do not have one.
const thing = (schema, first) => { const s = tr(schema.singular); return first ? s[0].toUpperCase() + s.slice(1) : s; };
const things = (schema) => { const s = tr(schema.label); return s === schema.label && !s.startsWith('LoRa') ? s.toLowerCase() : s; };

/** Plain text of a cell, used for exports. */
export function cellText(field, row, labelOf) {
  const v = row[field.name];
  if (v === undefined || v === null) return '';
  if (field.type === 'ref') return labelOf(field.ref, v);
  if (field.type === 'datetime') return fmtTime(v);
  return v;
}

function Cell({ field, row, labelOf, isTitle }) {
  const v = row[field.name];
  if (v === undefined || v === null || v === '') return <span className="text-[#9aa7b6]">-</span>;
  if (field.name === 'tag') return <EarTag id={row.id}>{v}</EarTag>;
  if (field.type === 'ref') return field.ref === 'animals' ? <EarTag id={v}>{labelOf('animals', v)}</EarTag> : labelOf(field.ref, v) || <span className="text-soft">{tr('Removed')}</span>;
  if (field.badge) return <Badge>{v}</Badge>;
  if (field.type === 'date') return <span className="whitespace-nowrap">{fmtDate(v)}</span>;
  if (field.type === 'datetime') return <span className="whitespace-nowrap">{fmtTime(v)}</span>;
  if (field.type === 'select') return tr(v);
  if (field.name === 'message') return <span className="font-semibold">{trMessage(v)}</span>;
  if (field.type === 'number') return <span className="whitespace-nowrap">{field.unit === '₹' ? `₹${fmtNumber(v, 2)}` : `${fmtNumber(v, 2)}${field.unit && field.unit !== 'animals' ? ` ${tr(field.unit)}` : ''}`}</span>;
  return <span className={isTitle ? 'font-semibold' : ''}>{v}</span>;
}

export function RecordForm({ name, row, initial, onDone, onClose }) {
  const schema = SCHEMA[name];
  const { lookups } = useLookups();
  const toast = useToast();
  const qc = useQueryClient();
  const editing = Boolean(row?.id);
  const fields = schema.fields.filter((f) => !f.readOnly && f.type !== 'polygon' && !(editing && f.createOnly));
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name,
    row?.[f.name] ?? initial?.[f.name] ?? (editing ? '' : f.default ?? (f.type === 'date' && f.name === 'date' ? todayLocal() : ''))])));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v, ...(k === 'farmId' && s.shedId !== undefined ? { shedId: '' } : {}) }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = editing ? await api.put(`/c/${name}/${row.id}`, values) : await api.post(`/c/${name}`, values);
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      toast(editing ? 'Changes saved' : tr('{x} added', { x: thing(schema, true) }));
      onDone?.(saved);
      onClose();
    } catch (err) { setError(err); setBusy(false); }
  };

  return (
    <Modal wide={fields.length > 6} title={editing ? tr('Edit {x}', { x: thing(schema) }) : tr('Add {x}', { x: thing(schema) })} onClose={onClose}>
      <form onSubmit={submit}>
        <div className={cx('grid gap-4', fields.length > 6 && 'sm:grid-cols-2')}>
          {fields.map((f) => (
            <Field key={f.name} label={f.unit ? `${tr(f.label)} (${tr(f.unit)})` : tr(f.label)} hint={tr(f.hint)} required={Boolean(f.required)} className={f.type === 'textarea' ? 'sm:col-span-full' : ''}>
              {(id) => {
                const common = { id, className: 'input', value: values[f.name], required: f.required, onChange: (e) => set(f.name, e.target.value) };
                if (f.type === 'select') return <select {...common}><option value="">{tr('Choose')}</option>{f.options.map((o) => <option key={o} value={o}>{tr(o)}</option>)}</select>;
                if (f.type === 'ref') {
                  const options = (lookups[f.ref] || []).filter((o) => (!o.off || o.id === values[f.name]) && (f.ref !== 'sheds' || !values.farmId || o.farmId === values.farmId));
                  return <Picker id={id} value={values[f.name]} required={f.required} options={options} onChange={(v) => set(f.name, v)} />;
                }
                if (f.type === 'textarea') return <textarea {...common} rows={3} maxLength={2000} />;
                if (f.type === 'number') return <input {...common} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step || 'any'} />;
                return <input {...common} type={f.type} maxLength={200} max={f.past ? todayLocal() : undefined} pattern={f.pattern} title={f.pattern && f.hint} />;
              }}
            </Field>
          ))}
        </div>
        <div className="mt-4"><ErrorNote error={error} /></div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-go" disabled={busy}>{busy ? tr('Saving') : editing ? tr('Save changes') : tr('Add {x}', { x: thing(schema) })}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ExportMenu({ load }) {
  const [run, busy] = useAction();
  const [open, setOpen] = useState(false);
  const go = (fn) => { setOpen(false); run(async () => { const d = await load(); await fn(d.title, d.columns, d.rows, d); }); };
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button className="btn" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}><Download className="size-4" />{busy ? tr('Preparing') : tr('Export')}</button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-40 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
          {[['Excel', toExcel], ['CSV', toCsv], ['PDF', toPdf]].map(([l, fn]) => <button key={l} className="block w-full px-3 py-2 text-left hover:bg-mist" onClick={() => go(fn)}>{l}</button>)}
        </div>
      )}
    </div>
  );
}

/**
 * Searchable, filterable, sortable and exportable table with add, edit and delete.
 * params: fixed query values. extra: [{ label, render(row) }] columns. hide: field names. actions(row): more row buttons.
 */
export function Collection({ name, params = {}, initial, hide = [], extra = [], actions, onRow, toolbar, empty, readOnly, useFarm = true }) {
  const schema = SCHEMA[name];
  const { can, farm } = useSession();
  const { lookups, labelOf } = useLookups();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const term = useDeferredValue(q);
  const [filters, setFilters] = useState({});
  const [showFilters, setShowFilters] = useState(false);
  const [sort, setSort] = useState({});
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null);
  const [removing, setRemoving] = useState(null);
  const limit = 25;

  const farmScoped = useFarm && farm && schema.fields.some((f) => f.name === 'farmId' || f.name === 'animalId');
  const query = {
    ...params, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v).map(([k, v]) => [`f_${k}`, v])),
    ...(farmScoped && { farm }), ...(term && { q: term }), ...(sort.name && { sort: sort.name, dir: sort.dir }),
  };
  const key = JSON.stringify([term, filters, farm, params]);
  useEffect(() => setPage(1), [key]);
  const { data, error, refetch, isFetching } = useApi(`/c/${name}`, { params: { ...query, page, limit }, cols: [name, 'sensors', ...refCols(schema)], placeholderData: (p) => p });

  const columns = schema.fields.filter((f) => f.list && !hide.includes(f.name));
  const filterFields = schema.fields.filter((f) => f.filter && !hide.includes(f.name) && !(farmScoped && f.name === 'farmId'));
  const canAdd = !readOnly && !schema.system && can(schema.module, 'w');
  const canEdit = canAdd && !schema.noEdit;
  const canDelete = !readOnly && !schema.system && can(schema.module, 'd');
  const pages = Math.max(1, Math.ceil((data?.total || 0) / limit));
  const filtered = Boolean(term || Object.values(filters).some(Boolean));

  const exportData = async () => {
    const all = await api.get(`/c/${name}`, { params: { ...query, limit: 10000 } });
    const fields = schema.fields.filter((f) => f.type !== 'polygon' && !hide.includes(f.name));
    return { title: schema.label, columns: fields.map((f) => ({ key: f.name, label: f.label })), rows: all.rows.map((r) => Object.fromEntries(fields.map((f) => [f.name, cellText(f, r, labelOf)]))) };
  };

  return (
    <div className="panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 no-print">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">{tr('Search {x}', { x: things(schema) })}</span>
          <Search className="absolute left-3.5 top-3 size-4 text-soft" />
          <input className="input pl-10" type="search" placeholder={tr('Search {x}', { x: things(schema) })} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {filterFields.length > 0 && <button className="btn md:hidden" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{tr('Filters')}{Object.values(filters).some(Boolean) && tr(' (on)')}</button>}
        <div className={cx('flex-wrap gap-2 md:contents', showFilters ? 'flex w-full' : 'hidden')}>
        {filterFields.map((f) => {
          if (f.type !== 'select' && f.type !== 'ref') {
            return <input key={f.name} className="input w-36" aria-label={tr(f.label)} placeholder={tr(f.label)} value={filters[f.name] || ''} onChange={(e) => setFilters((s) => ({ ...s, [f.name]: e.target.value }))} />;
          }
          const options = f.type === 'select' ? f.options.map((o) => ({ id: o, label: o })) : lookups[f.ref] || [];
          return (
            <select key={f.name} aria-label={tr(f.label)} className="input w-auto max-w-52" value={filters[f.name] || ''} onChange={(e) => setFilters((s) => ({ ...s, [f.name]: e.target.value }))}>
              <option value="">{tr('{x}: all', { x: tr(f.label) })}</option>
              {options.map((o) => <option key={o.id} value={o.id}>{f.type === 'select' ? tr(o.label) : o.label}</option>)}
            </select>
          );
        })}
        </div>
        {toolbar}
        <ExportMenu load={exportData} />
        {canAdd && <button className="btn btn-go" onClick={() => setForm({})}><Plus className="size-4" />{tr('Add {x}', { x: thing(schema) })}</button>}
      </div>

      {error && !data ? <div className="p-4"><ErrorNote error={error} onRetry={refetch} /></div> : !data ? <Spinner /> : !data.rows.length ? (
        <Empty title={filtered ? tr('Nothing matches') : tr('No {x} yet', { x: things(schema) })}>{filtered ? tr('Change the search or filters.') : tr(empty) || (canAdd ? tr('Use "Add {x}" to create the first one.', { x: thing(schema) }) : tr('Records will appear here once they are added.'))}</Empty>
      ) : (
        <div className={cx('overflow-x-auto', isFetching && 'opacity-95')}>
          <Table>
            <thead>
              <tr>
                {columns.map((f) => (
                  <th key={f.name} aria-sort={sort.name === f.name ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                    <button className="inline-flex items-center gap-1 font-medium hover:text-navy" onClick={() => setSort((s) => ({ name: f.name, dir: s.name === f.name && s.dir === 'asc' ? 'desc' : 'asc' }))}>
                      {tr(f.label)}{sort.name === f.name && (sort.dir === 'desc' ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />)}
                    </button>
                  </th>
                ))}
                {extra.map((x) => <th key={x.label}>{tr(x.label)}</th>)}
                {(canEdit || canDelete || actions) && <th className="no-print"><span className="sr-only">{tr('Actions')}</span></th>}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className={onRow ? 'go' : ''} onClick={onRow && (() => onRow(r))}>
                  {columns.map((f) => <td key={f.name} className={f.name === 'message' || f.type === 'textarea' ? 'min-w-64' : ''}><Cell field={f} row={r} labelOf={labelOf} isTitle={f.name === schema.title} /></td>)}
                  {extra.map((x) => <td key={x.label}>{x.render(r)}</td>)}
                  {(canEdit || canDelete || actions) && (
                    <td className="no-print" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        {actions?.(r)}
                        {canEdit && <button className="icon-btn" aria-label={tr('Edit {x}', { x: r[schema.title] })} title={tr('Edit')} onClick={() => setForm(r)}><Pencil className="size-4" /></button>}
                        {canDelete && <button className="icon-btn hover:text-danger" aria-label={tr('Delete {x}', { x: r[schema.title] })} title={tr('Delete')} onClick={() => setRemoving(r)}><Trash2 className="size-4" /></button>}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      {data?.total > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-soft">
          <p>{fmtNumber((page - 1) * limit + 1)} - {fmtNumber(Math.min(page * limit, data.total))} / {fmtNumber(data.total)}</p>
          {pages > 1 && (
            <div className="flex items-center gap-1 no-print">
              <button className="icon-btn" aria-label={tr('Previous page')} disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-5" /></button>
              <span>{tr('Page')} {page} / {pages}</span>
              <button className="icon-btn" aria-label={tr('Next page')} disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-5" /></button>
            </div>
          )}
        </div>
      )}

      {form && <RecordForm name={name} row={form.id ? form : null} initial={{ ...(farm && { farmId: farm }), ...initial }} onClose={() => setForm(null)} />}
      {removing && (
        <Confirm title={tr('Delete {x}', { x: thing(schema) })} action={tr('Delete {x}', { x: thing(schema) })} onClose={() => setRemoving(null)}
          onConfirm={async () => { await api.delete(`/c/${name}/${removing.id}`); await qc.invalidateQueries({ predicate: (x) => x.queryKey[0] !== 'me' }); toast(tr('{x} deleted', { x: thing(schema, true) })); }}>
          <p><strong>{cellText(schema.fields.find((f) => f.name === schema.title), removing, labelOf)}</strong>{' '}{tr('will be deleted permanently.')}
            {name === 'animals' && tr(' Its sensor history, milk, vaccination and treatment records are deleted too. To keep them, set the herd status to Sold or Deceased instead.')}
            {name === 'stockMovements' && tr(' The stock level is corrected automatically.')}</p>
        </Confirm>
      )}
    </div>
  );
}
