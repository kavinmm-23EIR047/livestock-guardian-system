'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ROLES, TENANT_ROLES } from '@/shared/roles';
import { api, useApi } from '@/lib/api';
import { ago } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, Confirm, ErrorNote, Field, Load, Modal, PageHead, Table, useAction } from '@/components/ui';
import { tr } from '@/lib/i18n';

const ABOUT = {
  owner: 'Full control, including users and the cloud connection',
  manager: 'Runs all farm records and settings, without users or cloud',
  vet: 'Treatment, vaccination, alerts and review of health limits',
  supervisor: 'Daily cattle, milk, stock, attendance and tasks',
  employee: 'Enters milk and work records and sees cattle',
};

function TempPassword({ user, onClose }) {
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

function AddUser({ onClose, onAdded }) {
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try { onAdded(await api.post('/users', Object.fromEntries(new FormData(e.target)))); } catch (err) { setError(err); }
  };
  return (
    <Modal title={tr('Add user')} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4">
        <Field label={tr('Name')}>{(id) => <input id={id} name="name" className="input" required maxLength={80} />}</Field>
        <Field label={tr('Email')}>{(id) => <input id={id} name="email" type="email" className="input" required />}</Field>
        <Field label={tr('Phone')} required={false}>{(id) => <input id={id} name="phone" type="tel" className="input" maxLength={20} />}</Field>
        <fieldset>
          <legend className="mb-1 font-semibold">{tr('Role')}</legend>
          {TENANT_ROLES.map((r) => (
            <label key={r} className="flex items-start gap-2 py-1.5">
              <input type="radio" name="role" value={r} defaultChecked={r === 'employee'} className="mt-1.5" />
              <span><strong>{tr(ROLES[r])}</strong><br /><span className="text-soft">{tr(ABOUT[r])}</span></span>
            </label>
          ))}
        </fieldset>
        <ErrorNote error={error} />
        <button className="btn btn-go">{tr('Add user')}</button>
      </form>
    </Modal>
  );
}

export default function UsersPage() {
  const { user: me } = useSession();
  const qc = useQueryClient();
  const query = useApi('/users');
  const [run, busy] = useAction();
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState(null);
  const [removing, setRemoving] = useState(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['/users'] });
  const patch = (u, body, message) => run(async () => {
    const r = await api.patch(`/users/${u.id}`, body);
    if (r.temporaryPassword) setSecret(r);
    await refresh();
  }, message);
  return (
    <>
      <PageHead title={tr('User management')} note={tr('People here can log in to this farm only.')}><button className="btn btn-go" onClick={() => setAdding(true)}>{tr('Add user')}</button></PageHead>
      <div className="panel overflow-x-auto">
        <Load query={query}>
          {(rows) => (
            <Table>
              <thead><tr><th>{tr('Name')}</th><th>{tr('Email')}</th><th>{tr('Role')}</th><th>{tr('Access')}</th><th>{tr('Last login')}</th><th><span className="sr-only">{tr('Actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((u) => {
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id}>
                      <td className="font-semibold">{u.name}{self && tr(' (you)')}</td>
                      <td>{u.email}</td>
                      <td>{self ? tr(ROLES[u.role]) : (
                        <select aria-label={`Role of ${u.name}`} className="input w-48" disabled={busy} value={u.role} onChange={(e) => patch(u, { role: e.target.value }, 'Role changed')}>
                          {TENANT_ROLES.map((r) => <option key={r} value={r}>{tr(ROLES[r])}</option>)}
                        </select>
                      )}</td>
                      <td><Badge tone={u.active ? 'good' : 'none'}>{u.active ? tr('Active') : tr('Deactivated')}</Badge></td>
                      <td className="whitespace-nowrap">{ago(u.lastLoginAt)}</td>
                      <td>{!self && (
                        <div className="flex justify-end gap-1">
                          <button className="btn btn-small" disabled={busy} onClick={() => patch(u, { resetPassword: true })}>{tr('Reset password')}</button>
                          <button className="btn btn-small" disabled={busy} onClick={() => patch(u, { active: !u.active }, u.active ? 'User deactivated' : 'User activated')}>{u.active ? tr('Deactivate') : tr('Activate')}</button>
                          <button className="btn btn-small text-danger" onClick={() => setRemoving(u)}>{tr('Delete')}</button>
                        </div>
                      )}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Load>
      </div>
      {adding && <AddUser onClose={() => setAdding(false)} onAdded={(u) => { setAdding(false); setSecret(u); refresh(); }} />}
      {secret && <TempPassword user={secret} onClose={() => setSecret(null)} />}
      {removing && (
        <Confirm title={tr('Delete user')} action={tr('Delete user')} onClose={() => setRemoving(null)} onConfirm={async () => { await api.delete(`/users/${removing.id}`); refresh(); }}>
          <p><strong>{removing.name}</strong>{' '}{tr('will lose access immediately. Farm records they entered are kept.')}</p>
        </Confirm>
      )}
    </>
  );
}
