'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BatteryFull, BatteryLow, BatteryMedium, CircleAlert, LoaderCircle, Wifi, WifiOff, X } from 'lucide-react';
import { useToast } from './providers';
import { tr, trMessage } from '@/lib/i18n';

export const cx = (...c) => c.filter(Boolean).join(' ');

export function Spinner({ label = tr('Loading') }) {
  return <div role="status" className="flex items-center justify-center gap-3 p-10 text-soft"><LoaderCircle className="size-5 animate-spin" />{label}</div>;
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger-pale p-3 text-danger">
      <CircleAlert className="mt-0.5 size-5 shrink-0" />
      <p className="flex-1">{trMessage(error.message || String(error))}</p>
      {onRetry && <button className="font-semibold underline" onClick={onRetry}>{tr('Try again')}</button>}
    </div>
  );
}

/** Loading, error and data states for one query. */
export function Load({ query, children }) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) return <div className="p-4"><ErrorNote error={query.error} onRetry={query.refetch} /></div>;
  return <Spinner />;
}

export function Empty({ title, children }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="font-cond text-lg font-semibold text-navy">{title}</p>
      <div className="mx-auto mt-1 max-w-md text-soft">{children}</div>
    </div>
  );
}

export function PageHead({ title, children, note }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-[26px] leading-tight">{title}</h1>
        {note && <p className="mt-1 max-w-[70ch] text-soft">{note}</p>}
      </div>
      <div className="flex flex-wrap gap-2 no-print">{children}</div>
    </div>
  );
}

export function Panel({ title, action, children, className, pad = true }) {
  return (
    <section className={cx('panel', className)}>
      {title && <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4"><h2 className="text-[15px]">{title}</h2>{action}</div>}
      <div className={pad ? 'px-5 pb-5 pt-3' : 'pt-2'}>{children}</div>
    </section>
  );
}

/** A table on wide screens. On phones each row becomes a card, with the column name beside every value. */
export function Table({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const names = [...ref.current.tHead.rows[0].cells].map((c) => (c.querySelector('.sr-only') ? '' : c.textContent));
    for (const row of ref.current.tBodies[0].rows) {
      [...row.cells].forEach((c, i) => { c.dataset.label = names[i] || ''; c.toggleAttribute('data-blank', ['', '-'].includes(c.textContent.trim()) && !c.querySelector('button, input, select, svg')); });
    }
  });
  return <table ref={ref} className="grid-table">{children}</table>;
}

export function Tabs({ tabs, value, onChange }) {
  const ref = useRef(null);
  // On a phone the chosen tab can be outside the visible part of the row.
  useEffect(() => {
    const row = ref.current, tab = row.querySelector('[aria-selected=true]');
    if (tab) row.scrollLeft = tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [value]);
  return (
    <div ref={ref} role="tablist" className="seg mb-4">
      {tabs.filter(Boolean).map(([key, label]) => (
        <button key={key} role="tab" aria-selected={value === key} onClick={() => onChange(key)}>
          {tr(label)}
        </button>
      ))}
    </div>
  );
}

const TONE = {
  good: 'bg-field-pale text-field-dark', bad: 'bg-danger-pale text-danger', warn: 'bg-warn-pale text-warn', info: 'bg-sky-pale text-[#1f4f9c]', none: 'bg-mist text-soft',
};
const TONE_OF = {
  Healthy: 'good', Sick: 'bad', 'Under observation': 'warn', Missing: 'bad', Critical: 'bad', High: 'warn', Medium: 'info', Low: 'none',
  Open: 'bad', Acknowledged: 'info', Resolved: 'good', Due: 'warn', Given: 'good', Skipped: 'none', Scheduled: 'info', Completed: 'good', Cancelled: 'none',
  'Under treatment': 'warn', Recovered: 'good', Referred: 'info', Pending: 'warn', Received: 'good', 'Stock in': 'good', 'Stock out': 'info',
  Present: 'good', 'Half day': 'warn', Absent: 'bad', Leave: 'info', 'To do': 'none', 'In progress': 'info', Done: 'good', Active: 'good', Left: 'none',
  Online: 'good', Offline: 'bad', Simulated: 'warn',
};
export function Badge({ children, tone }) {
  if (!children) return null;
  return <span className={cx('inline-block rounded-full px-2.5 sm:whitespace-nowrap py-0.5 text-[13px] font-medium', TONE[tone || TONE_OF[children] || 'none'])}>{tr(children)}</span>;
}

/** The animal's identity, everywhere. */
export function EarTag({ id, children, big }) {
  const cls = cx('ear-tag', big && 'ear-tag-big');
  if (!children) return null;
  return id ? <Link href={`/cattle/${id}`} className={cls} onClick={(e) => e.stopPropagation()}>{children}</Link> : <span className={cls}>{children}</span>;
}

export function Battery({ value }) {
  if (value === undefined || value === null) return <span className="text-soft">{tr('No data')}</span>;
  const Icon = value < 20 ? BatteryLow : value < 60 ? BatteryMedium : BatteryFull;
  return <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap', value < 20 && 'font-semibold text-danger')}><Icon className="size-5" />{value}%</span>;
}

export function Link2({ online }) {
  return <span className={cx('inline-flex items-center gap-1.5 font-semibold', online ? 'text-field-dark' : 'text-danger')}>{online ? <Wifi className="size-4" /> : <WifiOff className="size-4" />}{online ? tr('Online') : tr('Offline')}</span>;
}

export function Modal({ title, onClose, children, wide }) {
  const ref = useRef(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={cx('max-h-[92dvh] w-[calc(100vw-1.5rem)] overflow-auto rounded-2xl bg-white text-ink', wide ? 'max-w-3xl' : 'max-w-lg')}>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-5 py-3">
        <h2 id={id} className="text-xl">{title}</h2>
        <button className="icon-btn" aria-label={tr('Close')} onClick={onClose}><X className="size-5" /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export function Confirm({ title, children, action, onConfirm, onClose, danger = true }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try { await onConfirm(); onClose(); } catch (e) { setError(e); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <div className="mb-4">{children}</div>
      <ErrorNote error={error} />
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" onClick={onClose}>{tr('Cancel')}</button>
        <button className={cx('btn', danger ? 'btn-stop' : 'btn-go')} disabled={busy} onClick={go}>{busy ? tr('Working') : action}</button>
      </div>
    </Modal>
  );
}

export function Field({ label, hint, required, children, className }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}{!required && required !== undefined && <span className="font-normal text-soft">{' '}{tr('(optional)')}</span>}</label>
      {children(id)}
      {hint && <p className="mt-1 text-sm text-soft">{hint}</p>}
    </div>
  );
}

/** Dropdown that becomes a type-to-search list once there are many options. */
export function Picker({ id, value, onChange, options, required, placeholder = tr('Choose') }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const selected = options.find((o) => o.id === value);
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase();
    return options.filter((o) => !t || `${o.label} ${o.sub || ''}`.toLowerCase().includes(t)).slice(0, 50);
  }, [options, term]);
  const name = (o) => (o.sub ? `${o.label} (${tr(o.sub)})` : o.label);

  if (options.length <= 12) {
    return (
      <select id={id} className="input" value={value || ''} required={required} onChange={(e) => onChange(e.target.value)}>
        <option value="">{options.length ? placeholder : tr('Nothing added yet')}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{name(o)}</option>)}
      </select>
    );
  }
  const pick = (o) => { onChange(o?.id || ''); setOpen(false); setTerm(''); };
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setTerm(''); } }}>
      <input id={id} className="input" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} autoComplete="off" required={required && !value}
        placeholder={selected ? name(selected) : tr('Type to search')} value={open ? term : selected ? name(selected) : ''}
        onFocus={() => setOpen(true)} onChange={(e) => { setTerm(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          if (e.key === 'Enter' && open) { e.preventDefault(); if (shown[active]) pick(shown[active]); }
          if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }} />
      {value && !required && <button type="button" aria-label={tr('Clear')} className="absolute right-2 top-2.5 text-soft" onClick={() => pick(null)}><X className="size-5" /></button>}
      {open && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-line bg-white py-1 shadow-lg">
          {shown.map((o, i) => (
            <li key={o.id} role="option" aria-selected={o.id === value} tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); pick(o); }}
              className={cx('cursor-pointer px-3 py-1.5', i === active && 'bg-field-pale')}>{name(o)}</li>
          ))}
          {!shown.length && <li className="px-3 py-1.5 text-soft">{tr('No match')}</li>}
        </ul>
      )}
    </div>
  );
}

/** Wraps an async action with a busy flag and a toast for the outcome. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn, success) => {
    setBusy(true);
    try {
      const out = await fn();
      if (success) toast(success);
      return out;
    } catch (e) { toast(e.message, 'bad'); return undefined; } finally { setBusy(false); }
  };
  return [run, busy];
}

/** Shown once after an account is created or its password is reset. */
export function TempPassword({ user, onClose }) {
  return (
    <Modal title={tr('Temporary password')} onClose={onClose}>
      <p>{tr('Give these details to')}{' '}{user.name}{tr('. The password is shown only once and must be changed at first login.')}</p>
      <dl className="my-4 grid grid-cols-[100px_1fr] gap-2 rounded-xl bg-mist p-4">
        <dt className="text-soft">{tr('Email')}</dt><dd>{user.email}</dd>
        <dt className="text-soft">{tr('Password')}</dt><dd className="select-all font-semibold">{user.temporaryPassword}</dd>
      </dl>
      <button className="btn btn-go" onClick={onClose}>{tr('Done')}</button>
    </Modal>
  );
}
