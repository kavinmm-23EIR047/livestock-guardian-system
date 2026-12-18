'use client';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { api, useApi, useLookups } from '@/lib/api';
import { ago, fmtTime } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, EarTag, Field, Modal, PageHead, useAction } from '@/components/ui';
import { Collection } from '@/components/collection';
import { tr, trMessage } from '@/lib/i18n';

/** Beside the list on wide screens. Smaller screens use a Modal instead. */
function SidePanel({ title, onClose, children }) {
  return (
    <aside aria-label={title} className="panel sticky top-20 max-h-[calc(100vh-6rem)] self-start overflow-y-auto p-5">
      <div className="mb-3 flex items-start justify-between gap-2"><h2 className="text-lg">{title}</h2><button className="icon-btn -mr-2 -mt-1.5 shrink-0" aria-label={tr('Close')} onClick={onClose}><X className="size-5" /></button></div>
      {children}
    </aside>
  );
}

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(min-width: 1280px)');
    const read = () => setWide(m.matches);
    read();
    m.addEventListener('change', read);
    return () => m.removeEventListener('change', read);
  }, []);
  return wide;
}

function AlertDetail({ alert, onClose, as: Frame }) {
  const { can, showcase } = useSession();
  const { labelOf } = useLookups();
  const qc = useQueryClient();
  const [run, busy] = useAction();
  const [note, setNote] = useState('');
  const act = can('alerts', 'w') && alert.status !== 'Resolved';
  const people = useApi('/alerts/assignees', { enabled: act });
  const go = (action, body, message) => run(async () => {
    await api.post(`/alerts/${alert.id}/${action}`, body);
    await qc.invalidateQueries({ queryKey: ['/c/alerts'] });
    qc.invalidateQueries({ queryKey: ['/dashboard'] });
    onClose();
  }, message);
  const osm = `https://www.openstreetmap.org/?mlat=${alert.lat}&mlon=${alert.lng}#map=18/${alert.lat}/${alert.lng}`;
  const rows = [
    ['Cattle', alert.animalId && <EarTag id={alert.animalId}>{labelOf('animals', alert.animalId)}</EarTag>],
    ['Reading', alert.value !== undefined && `${alert.value} ${alert.unit || ''}`],
    ['Raised', fmtTime(alert.createdAt)],
    ['Condition', alert.clearedAt && alert.status !== 'Resolved' && `${tr('Back to normal')} ${ago(alert.clearedAt)}`],
    ['Location', alert.lat !== undefined && <a className="link" target="_blank" rel="noreferrer" href={osm}>{alert.lat}, {alert.lng}</a>],
    ['Assigned to', alert.assignedTo],
    ['Acknowledged', alert.acknowledgedBy && `${alert.acknowledgedBy}, ${fmtTime(alert.acknowledgedAt)}`],
    ['Resolved', alert.resolvedBy && `${alert.resolvedBy}, ${fmtTime(alert.resolvedAt)}`],
    ['Resolution', alert.resolution],
  ].filter(([, v]) => v);
  return (
    <Frame title={tr(alert.type)} onClose={onClose}>
      <p className="text-[15px]">{trMessage(alert.message)}</p>
      <div className="my-3 flex gap-2"><Badge>{alert.priority}</Badge><Badge>{alert.status}</Badge>{alert.simulated && !showcase && <Badge>{tr('Simulated')}</Badge>}</div>
      <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{tr(k)}</dt><dd>{v}</dd></div>)}</dl>
      <div className="my-4 rounded-xl bg-field-pale p-3"><p className="font-semibold text-field-dark">{tr('Recommended action')}</p><p>{tr(alert.action)}</p></div>
      {act && (
        <div className="grid gap-4 border-t border-line pt-4">
          <Field label={tr('Assign to')}>
            {(id) => (
              <select id={id} className="input" disabled={busy} value={alert.assignedToId || ''} onChange={(e) => e.target.value && go('assign', { userId: e.target.value }, 'Alert assigned')}>
                <option value="">{tr('Choose a person')}</option>
                {(people.data || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({tr(p.role)})</option>)}
              </select>
            )}
          </Field>
          <Field label={tr('What was done')} required={false}>{(id) => <textarea id={id} className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          <div className="flex justify-end gap-2">
            {alert.status === 'Open' && <button className="btn" disabled={busy} onClick={() => go('acknowledge', {}, 'Alert acknowledged')}>{tr('Acknowledge')}</button>}
            <button className="btn btn-go" disabled={busy} onClick={() => go('resolve', { note }, 'Alert resolved')}>{tr('Resolve')}</button>
          </div>
        </div>
      )}
    </Frame>
  );
}

export default function Alerts() {
  const { can } = useSession();
  const [open, setOpen] = useState(null);
  const wide = useWide();
  return (
    <>
      <PageHead title={tr('Alerts and notifications')} note={tr('Choose an alert to see the recommended action, assign it or resolve it.')}>
        {can('settings') && <Link className="btn" href="/settings?tab=notifications">{tr('Notification settings')}</Link>}
      </PageHead>
      <div className={open && wide ? 'grid grid-cols-[minmax(0,1fr)_360px] gap-5' : ''}>
      <Collection name="alerts" onRow={setOpen} empty="Alerts are raised automatically when a reading crosses a limit, a device goes silent or a due date comes near." />
      {open && <AlertDetail key={open.id} as={wide ? SidePanel : Modal} alert={open} onClose={() => setOpen(null)} />}
      </div>
    </>
  );
}
