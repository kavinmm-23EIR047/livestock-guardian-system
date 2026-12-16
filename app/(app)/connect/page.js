'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useSession, useToast } from '@/components/providers';
import { ErrorNote, Field, PageHead, Panel, Spinner } from '@/components/ui';
import { tr } from '@/lib/i18n';

export default function Connect() {
  const { user, can } = useSession();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ projectId: '', databaseURL: '' });
  const [key, setKey] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  if (!can('cloud')) return <p>{tr('Only the farm owner can connect a cloud.')}</p>;

  const readKey = async (file) => {
    setError(null);
    setKey(null);
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (json.type !== 'service_account') throw new Error('wrong file');
      setKey({ json, name: file.name });
      setForm((f) => ({ ...f, projectId: f.projectId || json.project_id }));
    } catch { setError(new Error('This is not a Firebase service account key. Choose the .json file downloaded in step 2.')); }
  };

  const finish = async (message, to) => {
    // Old farm data must not stay on screen when the cloud changes.
    localStorage.removeItem('lgs-farm');
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    await qc.invalidateQueries({ queryKey: ['me'] });
    toast(message);
    router.replace(to);
  };
  const connect = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy('connect');
    try {
      await api.post('/cloud/connect', { ...form, serviceAccount: key?.json });
      await finish('Your Firebase is connected', '/settings?tab=cloud');
    } catch (err) { setError(err); setBusy(''); }
  };
  const startDemo = async () => {
    setError(null);
    setBusy('demo');
    try { await api.post('/cloud/demo'); await finish('Demo farm opened', '/dashboard'); } catch (err) { setError(err); setBusy(''); }
  };

  if (busy === 'demo') return <Spinner label={tr('Preparing the demo farm')} />;
  return (
    <>
      <PageHead title={tr('Connect your farm cloud')} note={`All records and sensor data of ${user.tenant.name} are stored in your own Firebase project. No other customer can use or see it.`} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel title={tr('Prepare Firebase, about 5 minutes')}>
          <ol className="grid list-decimal gap-4 pl-5">
            <li><strong>{tr('Create a project and database.')}</strong>{' '}{tr('Open')}{' '}<a className="link" href="https://console.firebase.google.com" target="_blank" rel="noreferrer">{tr('console.firebase.google.com')}</a>{' '}{tr('and add a project. Then open Realtime Database, choose Create Database, pick the location closest to your farm and start in')}{' '}<strong>{tr('locked mode')}</strong>.</li>
            <li><strong>{tr('Download the key.')}</strong>{' '}{tr('Open Project settings, then Service accounts, and choose Generate new private key. Keep this .json file private: it opens your whole project.')}</li>
            <li><strong>{tr('Copy two values.')}</strong>{' '}{tr('The Firebase ID is the Project ID in Project settings. The Database URL is at the top of the Realtime Database page.')}</li>
          </ol>
        </Panel>
        <Panel title={tr('Connection details')}>
          <form onSubmit={connect} className="grid gap-4">
            <Field label={tr('Service account key (.json)')} hint={key ? `Loaded ${key.name}` : tr('Stored encrypted on the server and never shown again')}>
              {(id) => <input id={id} type="file" accept=".json,application/json" required={!key} onChange={(e) => readKey(e.target.files[0])} />}
            </Field>
            <Field label={tr('Firebase ID (Project ID)')}>
              {(id) => <input id={id} className="input" required placeholder={tr('green-valley-farm')} value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value.trim() })} />}
            </Field>
            <Field label={tr('Database URL')} hint={tr('Copy it exactly. The ending depends on the location you chose.')}>
              {(id) => <input id={id} type="url" className="input" required placeholder={`https://${form.projectId || 'your-project'}-default-rtdb.firebaseio.com`} value={form.databaseURL} onChange={(e) => setForm({ ...form, databaseURL: e.target.value.trim() })} />}
            </Field>
            <ErrorNote error={error} />
            <button className="btn btn-go" disabled={Boolean(busy)}>{busy === 'connect' ? tr('Checking access, up to 30 seconds') : tr('Connect Firebase')}</button>
          </form>
        </Panel>
      </div>
      {user.tenant.mode === 'none' && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-tag-edge bg-tag p-5 text-navy">
          <p className="max-w-[65ch]"><strong>{tr('Want to look around first?')}</strong>{' '}{tr('Open a demo farm with 60 simulated cattle. Nothing in it is real, and it is cleared when you connect.')}</p>
          <button className="btn" onClick={startDemo}>{tr('Open demo farm')}</button>
        </div>
      )}
    </>
  );
}
