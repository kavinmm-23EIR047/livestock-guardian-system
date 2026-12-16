'use client';
import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ErrorNote, Field } from '@/components/ui';
import { tr } from '@/lib/i18n';

export default function Forgot() {
  const [sent, setSent] = useState(null);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try { setSent(await api.post('/auth/forgot', Object.fromEntries(new FormData(e.target)))); } catch (err) { setError(err); }
  };
  if (sent) {
    return (
      <div className="grid gap-4">
        <h1 className="text-3xl">{sent.emailConfigured ? tr('Check your email') : tr('Email is not set up')}</h1>
        <p>{sent.emailConfigured ? tr('If that address has an account, a reset link is on its way. It works for one hour.') : tr('This server cannot send email yet. Ask your farm owner to reset your password from User management, or contact the platform administrator.')}</p>
        <p><Link className="link" href="/login">{tr('Back to log in')}</Link></p>
      </div>
    );
  }
  return (
    <form method="post" onSubmit={submit} className="grid gap-4">
      <h1 className="text-3xl">{tr('Reset your password')}</h1>
      <Field label={tr('Email')}>{(id) => <input id={id} name="email" type="email" className="input" required autoFocus />}</Field>
      <ErrorNote error={error} />
      <button className="btn btn-go">{tr('Send reset link')}</button>
      <p><Link className="link" href="/login">{tr('Back to log in')}</Link></p>
    </form>
  );
}
