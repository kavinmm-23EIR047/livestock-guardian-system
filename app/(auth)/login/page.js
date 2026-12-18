'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useSession } from '@/components/providers';
import { ErrorNote, Field } from '@/components/ui';
import { tr } from '@/lib/i18n';

export default function Login() {
  const router = useRouter();
  const { setUser } = useSession();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  useEffect(() => { api.get('/auth/demo').then((d) => setDemo(d.enabled)).catch(() => {}); }, []);
  const openDemo = async () => {
    setBusy(true);
    setError(null);
    try {
      setUser(await api.post('/auth/demo'));
      router.replace('/dashboard');
    } catch (err) { setError(err); setBusy(false); }
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await api.post('/auth/login', Object.fromEntries(new FormData(e.target)));
      setUser(user);
      router.replace(user.role === 'superadmin' ? '/platform' : '/dashboard');
    } catch (err) { setError(err); setBusy(false); }
  };
  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <h1 className="text-3xl">{tr('Log in to your farm')}</h1>
      <Field label={tr('Email')}>{(id) => <input id={id} name="email" type="email" className="input" autoComplete="username" required autoFocus />}</Field>
      <Field label={tr('Password')}>{(id) => <input id={id} name="password" type="password" className="input" autoComplete="current-password" required />}</Field>
      <ErrorNote error={error} />
      <button className="btn btn-go" disabled={busy}>{busy ? tr('Logging in') : tr('Log in')}</button>
      {demo && (
        <div className="grid gap-2 border-t pt-4">
          <button type="button" className="btn" onClick={openDemo} disabled={busy}>{tr('Try the demo farm')}</button>
          <p className="text-sm">{tr('Opens a sample farm with 60 simulated cattle. No sign-up needed.')}</p>
        </div>
      )}
      <p className="flex justify-between"><Link className="link" href="/register">{tr('Create a farm account')}</Link><Link className="link" href="/forgot">{tr('Forgot password')}</Link></p>
    </form>
  );
}
