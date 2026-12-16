'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, useApi } from '@/lib/api';
import { ago } from '@/lib/format';
import { Badge, Confirm, Empty, Load, PageHead, Table, useAction } from '@/components/ui';
import { tr } from '@/lib/i18n';

const MODE = { cloud: ['Own Firebase', 'good'], demo: ['Demo farm', 'warn'], none: ['Not connected', 'none'] };

export default function Platform() {
  const qc = useQueryClient();
  const query = useApi('/platform/tenants');
  const [run, busy] = useAction();
  const [stopping, setStopping] = useState(null);
  const change = async (t, suspended) => {
    await api.patch(`/platform/tenants/${t.id}`, { suspended });
    await qc.invalidateQueries({ queryKey: ['/platform/tenants'] });
  };
  return (
    <>
      <PageHead title={tr('Customers')} note={tr("Each customer's farm data is in their own Firebase project and cannot be opened from here.")} />
      <div className="panel overflow-x-auto">
        <Load query={query}>
          {(rows) => (!rows.length ? <Empty title={tr('No customers yet')}>{tr('Farm owners register themselves on the sign-up page.')}</Empty> : (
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
                    <td className="text-right">{t.suspended
                      ? <button className="btn btn-small" disabled={busy} onClick={() => run(() => change(t, false), 'Customer reactivated')}>{tr('Reactivate')}</button>
                      : <button className="btn btn-small" onClick={() => setStopping(t)}>{tr('Suspend')}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ))}
        </Load>
      </div>
      {stopping && (
        <Confirm title={tr('Suspend customer')} action={tr('Suspend customer')} onClose={() => setStopping(null)} onConfirm={() => change(stopping, true)}>
          <p>{tr('Everyone at')}{' '}<strong>{stopping.name}</strong>{' '}{tr('is logged out and their gateways stop being accepted. Their Firebase data is not touched.')}</p>
        </Confirm>
      )}
    </>
  );
}
