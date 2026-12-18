'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { SCHEMA, THRESHOLD_FIELDS } from '@/shared/schema';
import { api, useApi } from '@/lib/api';
import { ago, fmtNumber, fmtTime } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, Confirm, ErrorNote, Field, Load, PageHead, Panel, Spinner, Table, useAction } from '@/components/ui';
import { PasswordForm } from '@/components/password-form';
import { Tabbed } from '@/components/tabbed';
import { tr } from '@/lib/i18n';

const formData = (e) => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };

function useSave() {
  const qc = useQueryClient();
  const [run, busy] = useAction();
  const save = (body, message = 'Settings saved') => run(async () => {
    await api.put('/settings', body);
    await qc.invalidateQueries({ queryKey: ['/settings'] });
  }, message);
  return [save, busy];
}

function Limits() {
  const { can, user } = useSession();
  const query = useApi('/settings');
  const [save, busy] = useSave();
  const [run] = useAction();
  const edit = can('settings', 'w');
  return (
    <Load query={query}>
      {(s) => (
        <Panel title={tr('Alert limits')}>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            {s.review ? <Badge tone="good">{tr('Reviewed by')}{' '}{s.review.by}, {fmtTime(s.review.at)}</Badge> : <Badge tone="warn">{tr('Waiting for veterinary review')}</Badge>}
            {user.role === 'vet' && !s.review && <button className="btn btn-go btn-small" onClick={() => run(async () => { await api.post('/settings/review'); await query.refetch(); }, 'Limits confirmed')}>{tr('Confirm these limits')}</button>}
            <p className="text-soft">{tr('Normal values differ by species, age and climate. A veterinary doctor should confirm any change.')}</p>
          </div>
          <form key={JSON.stringify(s.thresholds)} onSubmit={(e) => save({ thresholds: formData(e) }, 'Limits saved')}>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {THRESHOLD_FIELDS.map((f) => (
                <Field key={f.name} label={`${tr(f.label)} (${tr(f.unit)})`}>
                  {(id) => <input id={id} name={f.name} type="number" className="input" min={f.min} max={f.max} step={f.step} defaultValue={s.thresholds[f.name]} disabled={!edit} required />}
                </Field>
              ))}
            </div>
            {edit && <button className="btn btn-go mt-5" disabled={busy}>{tr('Save limits')}</button>}
          </form>
        </Panel>
      )}
    </Load>
  );
}

const CHANNELS = [
  ['emails', 'Email addresses', 'email', 'One per line'],
  ['sms', 'SMS numbers', 'sms', 'One per line, with country code: +919876543210'],
  ['whatsapp', 'WhatsApp numbers', 'whatsapp', 'One per line, with country code'],
];

function Notifications() {
  const { can, user } = useSession();
  const query = useApi('/settings');
  const [save, busy] = useSave();
  const edit = can('settings', 'w');
  const lines = (v) => String(v).split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  const submit = (e) => {
    const d = formData(e);
    save({ notify: { minPriority: d.minPriority, emails: lines(d.emails), sms: lines(d.sms), whatsapp: lines(d.whatsapp) } });
  };
  const priority = (o) => ({ Critical: 'Critical alerts only', Low: 'All alerts' })[o] || `${o} priority and above`;
  return (
    <Load query={query}>
      {(s) => (
        <Panel title={tr('Who gets alerts')}>
          <p className="mb-4 text-soft">{tr('Alerts always appear on this website. Messages are also sent to the people below')}{s.demo && !user?.showcase ? tr(', except in the demo farm, which never sends messages') : ''}.</p>
          <form onSubmit={submit} className="grid max-w-2xl gap-5">
            <Field label={tr('Send messages for')}>
              {(id) => <select id={id} name="minPriority" className="input" defaultValue={s.notify.minPriority} disabled={!edit}>{SCHEMA.alerts.fields[0].options.map((o) => <option key={o} value={o}>{priority(o)}</option>)}</select>}
            </Field>
            {CHANNELS.map(([name, label, channel, hint]) => (
              <div key={name}>
                <Field label={tr(label)} hint={tr(hint)}>{(id) => <textarea id={id} name={name} rows={2} className="input" defaultValue={s.notify[name].join('\n')} disabled={!edit} />}</Field>
                {!s.channels[channel] && <p className="mt-1 text-sm text-warn">{tr('Not sent yet: this server has no')}{' '}{channel === 'email' ? tr('email account (SMTP)') : tr('Twilio account')}{' '}{tr('configured.')}</p>}
              </div>
            ))}
            {edit && <div><button className="btn btn-go" disabled={busy}>{tr('Save notifications')}</button></div>}
          </form>
        </Panel>
      )}
    </Load>
  );
}

function General() {
  const { can } = useSession();
  const query = useApi('/settings');
  const [save, busy] = useSave();
  const edit = can('settings', 'w');
  return (
    <Load query={query}>
      {(s) => (
        <Panel title={tr('General')}>
          <form onSubmit={(e) => save(formData(e))} className="grid max-w-md gap-4">
            <Field label={tr('Farm timezone')} hint={tr('Decides when a new day starts in milk, attendance and reports.')}>
              {(id) => <select id={id} name="timezone" className="input" defaultValue={s.timezone} disabled={!edit}>{[...new Set([s.timezone, ...Intl.supportedValuesOf('timeZone')])].map((z) => <option key={z} value={z}>{z}</option>)}</select>}
            </Field>
            <Field label={tr('Keep detailed sensor history (days)')} hint={tr('Older readings are deleted from your Firebase. Daily summaries stay.')}>
              {(id) => <input id={id} name="retentionDays" type="number" min={7} max={365} className="input" defaultValue={s.retentionDays} disabled={!edit} required />}
            </Field>
            {edit && <div><button className="btn btn-go" disabled={busy}>{tr('Save')}</button></div>}
          </form>
        </Panel>
      )}
    </Load>
  );
}

function Cloud() {
  const { demo, user } = useSession();
  const qc = useQueryClient();
  const router = useRouter();
  const query = useApi('/cloud');
  const [dialog, setDialog] = useState('');
  const [typed, setTyped] = useState('');
  const leave = async () => {
    await api.delete('/cloud', { data: { confirm: typed } });
    localStorage.removeItem('lgs-farm');
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    await qc.invalidateQueries({ queryKey: ['me'] });
    router.replace('/connect');
  };
  if (demo && user?.showcase) {
    return (
      <Panel title={tr('Farm cloud')}>
        <p>{tr('Your farm data is stored securely in the Livestock Guardian cloud.')}</p>
      </Panel>
    );
  }
  if (demo) {
    return (
      <Panel title={tr('Farm cloud')}>
        <p className="mb-4">{tr('You are using the demo farm. Connect your own Firebase project to store real data.')}</p>
        <div className="flex gap-2"><Link className="btn btn-go" href="/connect">{tr('Connect Firebase')}</Link><button className="btn" onClick={() => setDialog('leave')}>{tr('Close demo farm')}</button></div>
        {dialog && <Confirm title={tr('Close demo farm')} action={tr('Close demo farm')} onClose={() => setDialog('')} onConfirm={leave}><p>{tr('The sample data and anything you changed in it will be cleared.')}</p></Confirm>}
      </Panel>
    );
  }
  return (
    <Load query={query}>
      {(c) => {
        const facts = [
          ['Connection', c.reachable ? <Badge tone="good">{tr('Connected')}</Badge> : <Badge tone="bad">{tr('Not reachable')}</Badge>],
          ['Firebase ID', c.projectId], ['Database URL', c.databaseURL], ['Folder in the database', c.path],
          ['Service account', c.clientEmail], ['Connected since', fmtTime(c.connectedAt)], ['Cattle stored', c.animals !== undefined && fmtNumber(c.animals)],
        ].filter(([, v]) => v);
        return (
          <Panel title={tr('Farm cloud')}>
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-[200px_1fr]">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{tr(k)}</dt><dd className="break-all">{v}</dd></div>)}</dl>
            {c.rulesOpen && (
              <div className="mt-5 rounded-xl border border-danger/30 bg-danger-pale p-4 text-danger">
                <p><strong>{tr('Your database is open to the public.')}</strong>{' '}{tr('Its rules let anyone on the internet read or change it. Lock it now; this website and your sensors keep working.')}</p>
                <button className="btn btn-stop mt-3" onClick={() => setDialog('lock')}>{tr('Lock my database')}</button>
              </div>
            )}
            {c.rulesOpen === false && <p className="mt-5 text-field-dark">{tr('The database is not open to the public.')}</p>}
            {c.rulesOpen === null && <p className="mt-5 text-soft">{tr('The Firebase connection is reachable, but database rules could not be checked.')}</p>}
            <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5"><Link className="btn" href="/connect">{tr('Change key or project')}</Link><button className="btn text-danger" onClick={() => setDialog('leave')}>{tr('Disconnect')}</button></div>
            {dialog === 'lock' && (
              <Confirm danger={false} title={tr('Lock my database')} action={tr('Lock database')} onClose={() => setDialog('')} onConfirm={async () => { await api.post('/cloud/lock-rules'); await query.refetch(); }}>
                <p>{tr('This replaces')}{' '}<strong>{tr('all')}</strong>{' '}{tr('Realtime Database rules of')}{' '}{c.projectId}{' '}{tr('with locked rules. If another app uses the same project directly, it will lose access.')}</p>
              </Confirm>
            )}
            {dialog === 'leave' && (
              <Confirm title={tr('Disconnect Firebase')} action={tr('Disconnect')} onClose={() => setDialog('')} onConfirm={leave}>
                <p className="mb-4">{tr('Your data stays in Firebase, but this website and your gateways stop working with it. Device keys are deleted and must be created again after reconnecting.')}</p>
                <Field label={`Type ${c.projectId} to confirm`}>{(id) => <input id={id} className="input" value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field>
              </Confirm>
            )}
          </Panel>
        );
      }}
    </Load>
  );
}

function Account() {
  const { user } = useSession();
  const qc = useQueryClient();
  const [run] = useAction();
  const sessions = useApi('/auth/sessions');
  const saveProfile = (e) => {
    const body = formData(e);
    run(async () => qc.setQueryData(['me'], await api.patch('/auth/me', body)), 'Profile saved');
  };
  const end = (s) => run(async () => { await api.delete(`/auth/sessions/${s.id}`); await sessions.refetch(); }, 'Logged out that device');
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Panel title={tr('Your profile')}>
        <form className="grid max-w-md gap-4" onSubmit={saveProfile}>
          <Field label={tr('Name')}>{(id) => <input id={id} name="name" className="input" defaultValue={user.name} required maxLength={80} />}</Field>
          <Field label={tr('Phone')} required={false}>{(id) => <input id={id} name="phone" type="tel" className="input" defaultValue={user.phone} maxLength={20} />}</Field>
          <p className="text-soft">{user.email}, {tr(user.roleName)}</p>
          <div><button className="btn btn-go">{tr('Save profile')}</button></div>
        </form>
      </Panel>
      <Panel title={tr('Change password')}><PasswordForm /></Panel>
      <Panel title={tr('Where you are logged in')} pad={false} className="xl:col-span-2">
        <Load query={sessions}>
          {(rows) => (
            <ul className="divide-y divide-line">
              {rows.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0"><p className="max-w-[80ch] truncate">{s.userAgent}</p><p className="text-sm text-soft">{s.ip}{tr(', active')}{' '}{ago(s.lastSeenAt)}</p></div>
                  {s.current ? <Badge tone="good">{tr('This device')}</Badge> : <button className="btn btn-small" onClick={() => end(s)}>{tr('Log out')}</button>}
                </li>
              ))}
            </ul>
          )}
        </Load>
      </Panel>
    </div>
  );
}

function ActivityLog() {
  const [page, setPage] = useState(1);
  const { data, error } = useApi('/audit', { params: { page }, placeholderData: (p) => p });
  if (error) return <ErrorNote error={error} />;
  if (!data) return <Spinner />;
  return (
    <Panel title={tr('Activity log, last 180 days')} pad={false}>
      <div className="overflow-x-auto">
        <Table>
          <thead><tr><th>{tr('Time')}</th><th>{tr('Person')}</th><th>{tr('Action')}</th><th>{tr('Detail')}</th></tr></thead>
          <tbody>{data.rows.map((r) => <tr key={r.id}><td className="whitespace-nowrap">{fmtTime(r.at)}</td><td>{r.userName}</td><td>{r.action}</td><td>{r.detail}</td></tr>)}</tbody>
        </Table>
      </div>
      {data.total > 50 && <div className="flex justify-end gap-2 border-t border-line p-3"><button className="btn btn-small" disabled={page === 1} onClick={() => setPage(page - 1)}>{tr('Newer')}</button><button className="btn btn-small" disabled={page * 50 >= data.total} onClick={() => setPage(page + 1)}>{tr('Older')}</button></div>}
    </Panel>
  );
}

export default function SettingsPage() {
  const { can } = useSession();
  return (
    <>
      <PageHead title={tr('System settings')} />
      <Tabbed tabs={[
        can('settings') && ['limits', 'Alert limits', () => <Limits />],
        can('settings') && ['notifications', 'Notifications', () => <Notifications />],
        can('settings') && ['general', 'General', () => <General />],
        can('cloud') && ['cloud', 'Farm cloud', () => <Cloud />],
        ['account', 'Your account', () => <Account />],
        can('audit') && ['activity', 'Activity log', () => <ActivityLog />],
      ]} />
    </>
  );
}
