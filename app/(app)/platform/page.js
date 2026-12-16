'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, useApi } from '@/lib/api';
import { ago } from '@/lib/format';
import { Badge, Confirm, Empty, ErrorNote, Field, Load, Modal, PageHead, TempPassword, Table, useAction } from '@/components/ui';
import { tr } from '@/lib/i18n';

const MODE = { cloud: ['Own Firebase', 'good'], demo: ['Demo farm', 'warn'], none: ['Not connected', 'none'] };

function LoginForm({ customer, onClose, onSaved }) {
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    const body = Object.fromEntries(new FormData(e.target));
    try {
      await onSaved(customer ? await api.patch(`/platform/tenants/${customer.id}/login`, body) : await api.post('/platform/tenants', body));
    } catch (err) { setError(err); }
  };
  return (
    <Modal title={customer ? tr('Edit login') : tr('Add customer')} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        {!customer && <Field label={tr('Farm')}>{(id) => <input id={id} name="farmName" className="input" required maxLength={80} />}</Field>}
        <Field label={tr('Name')}>{(id) => <input id={id} name="name" className="input" required maxLength={80} defaultValue={customer?.owner.name} />}</Field>
        <Field label={tr('Email')}>{(id) => <input id={id} name="email" type="email" className="input" required defaultValue={customer?.owner.email} />}</Field>
        <ErrorNote error={error} />
        <button className="btn btn-go">{customer ? tr('Save') : tr('Add customer')}</button>
      </form>
    </Modal>
  );
}

export default function Platform() {
  const qc = useQueryClient();
  const query = useApi('/platform/tenants');
  const [run, busy] = useAction();
  const [stopping, setStopping] = useState(null);
  const [editing, setEditing] = useState(null); // 'new' or a customer
  const [resetting, setResetting] = useState(null);
  const [secret, setSecret] = useState(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['/platform/tenants'] });
  const change = async (t, suspended) => {
    await api.patch(`/platform/tenants/${t.id}`, { suspended });
    await refresh();
  };
  return (
    <>
      <PageHead title={tr('Customers')} note={tr("Each customer's farm data is in their own Firebase project and cannot be opened from here.")}><button className="btn btn-go" onClick={() => setEditing('new')}>{tr('Add customer')}</button></PageHead>
      <div className="panel overflow-x-auto">
        <Load query={query}>
          {(rows) => (!rows.length ? <Empty title={tr('No customers yet')}>{tr('Add a customer here, or let farm owners register on the sign-up page.')}</Empty> : (
            <Table>
              <thead><tr><th>{tr('Farm')}</th><th>{tr('Owner')}</th><th>{tr('Cloud')}</th><th>{tr('Firebase ID')}</th><th>{tr('Users')}</th><th>{tr('Gateways')}</th><th>{tr('Last login')}</th><th>{tr('Status')}</th><th><span className="sr-only">{tr('Actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td className="font-semibold">{t.name}</td>
                    <td>{t.owner?.name}<br /><span className="text-sm text-soft">{t.owner?.email}</span></td>
                    <td><Badge tone={MODE[t.mode][1]}>{MODE[t.mode][0]}</Badge></td>
                    <td>{t.projectId || '-'}</td>
                    <td>{t.users}</td>
                    <td>{t.gateways}</td>
                    <td className="whitespace-nowrap">{ago(t.lastLoginAt)}</td>
                    <td><Badge tone={t.suspended ? 'bad' : 'good'}>{t.suspended ? tr('Suspended') : tr('Active')}</Badge></td>
                    <td><div className="flex justify-end gap-1">
                      {t.owner && <button className="btn btn-small" onClick={() => setEditing(t)}>{tr('Edit login')}</button>}
                      {t.owner && <button className="btn btn-small" onClick={() => setResetting(t)}>{tr('Reset password')}</button>}
                      {t.suspended
                      ? <button className="btn btn-small" disabled={busy} onClick={() => run(() => change(t, false), 'Customer reactivated')}>{tr('Reactivate')}</button>
                      : <button className="btn btn-small" onClick={() => setStopping(t)}>{tr('Suspend')}</button>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ))}
        </Load>
      </div>
      {editing && <LoginForm customer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={async (r) => { setEditing(null); if (r.temporaryPassword) setSecret(r); await refresh(); }} />}
      {secret && <TempPassword user={secret} onClose={() => setSecret(null)} />}
      {resetting && (
        <Confirm title={tr('Reset password')} action={tr('Reset password')} onClose={() => setResetting(null)} onConfirm={async () => { setSecret(await api.patch(`/platform/tenants/${resetting.id}/login`, { resetPassword: true })); await refresh(); }}>
          <p><strong>{resetting.owner.email}</strong>{' '}{tr('is logged out and gets a new temporary password.')}</p>
        </Confirm>
      )}
      {stopping && (
        <Confirm title={tr('Suspend customer')} action={tr('Suspend customer')} onClose={() => setStopping(null)} onConfirm={() => change(stopping, true)}>
          <p>{tr('Everyone at')}{' '}<strong>{stopping.name}</strong>{' '}{tr('is logged out and their gateways stop being accepted. Their Firebase data is not touched.')}</p>
        </Confirm>
      )}
    </>
  );
}
