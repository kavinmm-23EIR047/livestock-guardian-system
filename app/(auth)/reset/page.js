'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ErrorNote, Field } from '@/components/ui';
import { tr } from '@/lib/i18n';

export default function Reset() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    const token = new URLSearchParams(window.location.search).get('token') || '';
    try { await api.post('/auth/reset', { token, password: new FormData(e.target).get('password') }); setDone(true); } catch (err) { setError(err); }
  };
  if (done) return <div className="grid gap-4"><h1 className="text-3xl">{tr('Password changed')}</h1><p><Link className="link" href="/login">{tr('Log in with your new password')}</Link></p></div>;
  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <h1 className="text-3xl">{tr('Choose a new password')}</h1>
      <Field label={tr('New password')} hint={tr('At least 8 characters')}>{(id) => <input id={id} name="password" type="password" className="input" autoComplete="new-password" minLength={8} required autoFocus />}</Field>
      <ErrorNote error={error} />
      <button className="btn btn-go">{tr('Change password')}</button>
    </form>
  );
}
