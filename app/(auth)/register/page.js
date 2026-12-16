'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useSession } from '@/components/providers';
import { ErrorNote, Field } from '@/components/ui';
import { tr } from '@/lib/i18n';

export default function Register() {
  const router = useRouter();
  const { setUser } = useSession();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setUser(await api.post('/auth/register', { ...Object.fromEntries(new FormData(e.target)), timezone }));
      router.replace('/connect');
    } catch (err) { setError(err); setBusy(false); }
  };
  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <div>
        <h1 className="text-3xl">{tr('Create a farm account')}</h1>
        <p className="mt-1 text-soft">{tr('You become the farm owner. Next you connect your own Firebase project, and all farm data stays there.')}</p>
      </div>
      <Field label={tr('Farm or company name')}>{(id) => <input id={id} name="farmName" className="input" maxLength={80} required autoFocus />}</Field>
      <Field label={tr('Your name')}>{(id) => <input id={id} name="name" className="input" autoComplete="name" maxLength={80} required />}</Field>
      <Field label={tr('Email')}>{(id) => <input id={id} name="email" type="email" className="input" autoComplete="username" required />}</Field>
      <Field label={tr('Password')} hint={tr('At least 8 characters')}>{(id) => <input id={id} name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />}</Field>
      <ErrorNote error={error} />
      <button className="btn btn-go" disabled={busy}>{busy ? tr('Creating account') : tr('Create account')}</button>
      <p>{tr('Already registered?')}{' '}<Link className="link" href="/login">{tr('Log in')}</Link></p>
    </form>
  );
}
