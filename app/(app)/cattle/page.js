'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { SCHEMA } from '@/shared/schema';
import { api } from '@/lib/api';
import { readTable, toCsv, toExcel } from '@/lib/export';
import { useSession } from '@/components/providers';
import { Badge, ErrorNote, Modal, PageHead } from '@/components/ui';
import { Collection } from '@/components/collection';
import { tr } from '@/lib/i18n';

const SAMPLE = { tag: 'C-0001', name: 'Lakshmi', type: 'Cow', breed: 'Gir', gender: 'Female', dob: '2021-04-12', weight: 420, healthStatus: 'Healthy', lactation: 'Lactating', farmId: 'Your farm name', status: 'Active' };

function ImportDialog({ onClose }) {
  const qc = useQueryClient();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const template = (fn) => fn('Cattle import template', SCHEMA.animals.fields.map((f) => ({ key: f.name, label: f.label })), [SAMPLE]);
  const load = async (file) => {
    if (!file) return;
    setBusy(true); setError(null); setResult(null);
    try {
      setResult(await api.post('/animals/import', { rows: await readTable(file) }));
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={tr('Import cattle')} onClose={onClose}>
      <p>{tr('Fill in the template and upload it as Excel or CSV. Farms and sheds must already exist; write their names exactly. Dates look like 2021-04-12.')}</p>
      <div className="my-4 flex gap-2">
        <button className="btn" onClick={() => template(toExcel)}>{tr('Excel template')}</button>
        <button className="btn" onClick={() => template(toCsv)}>{tr('CSV template')}</button>
      </div>
      <label className="block rounded-xl border-2 border-dashed border-line p-6 text-center">
        <span className="mb-2 block font-semibold">{busy ? tr('Importing') : tr('Choose the filled file')}</span>
        <input type="file" accept=".csv,.xlsx" disabled={busy} onChange={(e) => { load(e.target.files[0]); e.target.value = ''; }} />
      </label>
      <div className="mt-4"><ErrorNote error={error} /></div>
      {result && (
        <div className="mt-4">
          <p className="font-semibold">{result.created}{' '}{tr('animals added')}{result.errors.length ? `, ${result.errors.length} rows need fixing` : ''}.</p>
          {result.errors.length > 0 && <ul className="mt-2 max-h-56 overflow-auto rounded-xl border border-line p-3 text-sm">{result.errors.map((e) => <li key={e.row}>{tr('Row')}{' '}{e.row}: {e.error}</li>)}</ul>}
        </div>
      )}
    </Modal>
  );
}

export default function Cattle() {
  const router = useRouter();
  const { can } = useSession();
  const [importing, setImporting] = useState(false);
  return (
    <>
      <PageHead title={tr('Cattle management')}>{can('cattle', 'w') && <button className="btn" onClick={() => setImporting(true)}><Upload className="size-4" />{tr('Import from Excel or CSV')}</button>}</PageHead>
      <Collection name="animals" onRow={(r) => router.push(`/cattle/${r.id}`)} extra={[{ label: 'Sensor', render: (r) => (r.missing ? <Badge tone="bad">{tr('Missing')}</Badge> : r.sensor ? <Badge>{r.sensor.online ? tr('Online') : tr('Offline')}</Badge> : <span className="text-soft">{tr('None')}</span>) }]} />
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}
