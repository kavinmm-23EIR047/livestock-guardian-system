'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useToast } from './providers';
import { ErrorNote, Field } from './ui';
import { tr } from '@/lib/i18n';

export function PasswordForm() {
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    const form = e.target;
    setError(null);
    try {
      await api.post('/auth/password', Object.fromEntries(new FormData(form)));
      form.reset();
      toast('Password changed. Other devices were logged out.');
      qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) { setError(err); }
  };
  return (
    <form method="post" onSubmit={submit} className="grid max-w-md gap-4">
      <Field label={tr('Current password')}>{(id) => <input id={id} name="current" type="password" className="input" autoComplete="current-password" required />}</Field>
      <Field label={tr('New password')} hint={tr('At least 8 characters')}>{(id) => <input id={id} name="password" type="password" className="input" autoComplete="new-password" minLength={8} required />}</Field>
      <ErrorNote error={error} />
      <div><button className="btn btn-go">{tr('Change password')}</button></div>
    </form>
  );
}
