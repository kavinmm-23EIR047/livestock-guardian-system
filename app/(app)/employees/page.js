'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, useApi } from '@/lib/api';
import { todayLocal } from '@/lib/format';
import { useSession } from '@/components/providers';
import { Empty, Load, PageHead, Panel, cx, useAction } from '@/components/ui';
import { Collection } from '@/components/collection';
import { Tabbed } from '@/components/tabbed';
import { tr } from '@/lib/i18n';

const STATES = ['Present', 'Half day', 'Absent', 'Leave'];

/** One tap per person: marks or corrects attendance for a whole shift. */
function Attendance() {
  const { farm, can } = useSession();
  const qc = useQueryClient();
  const [run, busy] = useAction();
  const [date, setDate] = useState(todayLocal);
  const staff = useApi('/c/employees', { params: { f_status: 'Active', limit: 1000, ...(farm && { farm }) }, cols: ['employees'] });
  const marked = useApi('/c/attendance', { params: { from: date, to: date, limit: 1000 }, cols: ['attendance'] });
  const mark = (employeeId, status) => run(async () => {
    const row = marked.data.rows.find((r) => r.employeeId === employeeId);
    if (row) await api.put(`/c/attendance/${row.id}`, { status });
    else await api.post('/c/attendance', { date, employeeId, status });
    await qc.invalidateQueries({ queryKey: ['/c/attendance'] });
  });
  return (
    <div className="grid gap-5">
      <Panel title={tr('Mark attendance')} pad={false} action={<input type="date" aria-label={tr('Date')} className="input w-auto" value={date} max={todayLocal()} onChange={(e) => e.target.value && setDate(e.target.value)} />}>
        <Load query={staff}>
          {({ rows }) => (!rows.length ? <Empty title={tr('No active employees')}>{tr('Add employees first.')}</Empty> : (
            <ul className="divide-y divide-line">
              {rows.map((e) => {
                const now = marked.data?.rows.find((r) => r.employeeId === e.id)?.status;
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <span><strong>{e.name}</strong> <span className="text-soft">{e.role}, {tr(e.shift)} {tr('shift')}</span></span>
                    <span className="flex flex-wrap gap-1" role="group" aria-label={`${tr('Attendance')}: ${e.name}`}>
                      {STATES.map((s) => (
                        <button key={s} aria-pressed={now === s} disabled={busy || !marked.data || !can('employees', 'w')} onClick={() => now !== s && mark(e.id, s)}
                          className={cx('btn btn-small', now === s && 'border-navy bg-navy text-white hover:!bg-navy')}>{tr(s)}</button>
                      ))}
                    </span>
                  </li>
                );
              })}
            </ul>
          ))}
        </Load>
      </Panel>
      <Collection name="attendance" useFarm={false} />
    </div>
  );
}

const NEXT = { 'To do': ['In progress', 'Start'], 'In progress': ['Done', 'Mark done'] };

function Tasks() {
  const { can } = useSession();
  const qc = useQueryClient();
  const [run, busy] = useAction();
  const advance = (t) => run(async () => {
    await api.put(`/c/tasks/${t.id}`, { status: NEXT[t.status][0] });
    await qc.invalidateQueries({ queryKey: ['/c/tasks'] });
  }, NEXT[t.status][0] === 'Done' ? 'Task done' : 'Task started');
  return <Collection name="tasks" actions={can('tasks', 'w') ? (t) => NEXT[t.status] && <button className="btn btn-small" disabled={busy} onClick={() => advance(t)}>{tr(NEXT[t.status][1])}</button> : undefined} />;
}

export default function Employees() {
  const { can } = useSession();
  return (
    <>
      <PageHead title={tr('Employee management')} />
      <Tabbed tabs={[
        can('employees') && ['staff', 'Employees', () => <Collection name="employees" />],
        can('employees') && ['attendance', 'Attendance', () => <Attendance />],
        ['tasks', 'Tasks', () => <Tasks />],
        ['work', 'Daily work', () => <Collection name="workRecords" />],
      ]} />
    </>
  );
}
