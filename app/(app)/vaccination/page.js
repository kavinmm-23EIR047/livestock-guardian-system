'use client';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { todayLocal } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Badge, PageHead, useAction } from '@/components/ui';
import { Collection } from '@/components/collection';
import { tr } from '@/lib/i18n';

export default function Vaccination() {
  const { can } = useSession();
  const qc = useQueryClient();
  const [run, busy] = useAction();
  const give = (v) => run(async () => {
    await api.put(`/c/vaccinations/${v.id}`, { status: 'Given' });
    await qc.invalidateQueries({ queryKey: ['/c/vaccinations'] });
  }, v.repeatDays ? 'Marked as given. Next dose scheduled.' : 'Marked as given');
  return (
    <>
      <PageHead title={tr('Vaccination management')} note={tr('Vaccination and deworming schedules. Reminders are raised as alerts before each due date.')} />
      <Collection name="vaccinations" extra={[{ label: 'Timing', render: (v) => (v.status === 'Due' && v.dueDate < todayLocal() ? <Badge tone="bad">{tr('Overdue')}</Badge> : null) }]}
        actions={can('vaccination', 'w') ? (v) => v.status === 'Due' && <button className="btn btn-small" disabled={busy} onClick={() => give(v)}>{tr('Mark given')}</button> : undefined} />
    </>
  );
}
