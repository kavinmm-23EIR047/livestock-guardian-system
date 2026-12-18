'use client';
import { FileSpreadsheet } from 'lucide-react';
import { SCHEMA } from '@/shared/schema';
import { api, useLookups } from '@/lib/api';
import { fmtTime } from '@/lib/format';
import { toWorkbook } from '@/lib/export';
import { tr } from '@/lib/i18n';
import { cellText } from './collection';
import { useSession } from './providers';
import { useAction } from './ui';

const RECORDS = [['milk', 'Milk'], ['vaccinations', 'Vaccination'], ['medicalRecords', 'Treatments'], ['appointments', 'Appointments'], ['alerts', 'Alerts']];
const READINGS = [['time', 'Time', 22], ['bodyTemp', 'Body temperature (°C)'], ['heartRate', 'Heart rate (BPM)'], ['ambientTemp', 'Air temperature (°C)'], ['battery', 'Battery (%)'], ['lat', 'Latitude'], ['lng', 'Longitude'], ['source', 'Source']];

/** Saves everything recorded about one animal as an Excel file, one sheet for each kind of record the user may see. */
export function CowExcelButton({ animal }) {
  const { can, showcase } = useSession();
  const { labelOf } = useLookups();
  const [run, busy] = useAction();
  const download = () => run(async () => {
    const details = SCHEMA.animals.fields.map((f) => ({ field: f.label, value: cellText(f, animal, labelOf) }));
    const last = animal.sensor?.last;
    if (last) details.push({ field: 'Sensor node', value: animal.sensor.nodeId }, { field: 'Last contact', value: fmtTime(animal.sensor.lastSeenAt) }, { field: 'Last body temperature (°C)', value: last.bodyTemp }, { field: 'Last heart rate (BPM)', value: last.heartRate });
    const sheets = [{ sheet: 'Details', columns: [{ key: 'field', label: 'Field', width: 28 }, { key: 'value', label: 'Value', width: 40 }], rows: details }];
    if (can('monitoring')) {
      const rows = await api.get(`/animals/${animal.id}/history`, { params: { hours: 720 } });
      sheets.push({ sheet: 'Health, last 30 days', columns: READINGS.map(([key, label, width]) => ({ key, label, width })), rows: rows.map((r) => ({ ...r, time: new Date(r.ts).toLocaleString('sv-SE').slice(0, 16), source: r.sim && !showcase ? 'Simulated' : 'Collar' })) });
    }
    const lists = await Promise.all(RECORDS.filter(([name]) => can(SCHEMA[name].module)).map(async ([name, sheet]) => {
      const { rows } = await api.get(`/c/${name}`, { params: { animal: animal.id, limit: 10000 } });
      const fields = SCHEMA[name].fields.filter((f) => f.name !== 'animalId');
      return { sheet, columns: fields.map((f) => ({ key: f.name, label: f.label })), rows: rows.map((r) => Object.fromEntries(fields.map((f) => [f.name, cellText(f, r, labelOf)]))) };
    }));
    await toWorkbook(`${animal.tag} ${animal.name || ''}`.trim(), [...sheets, ...lists]);
  });
  return <button className="btn" disabled={busy} onClick={download}><FileSpreadsheet className="size-4" aria-hidden="true" />{busy ? tr('Preparing') : 'Excel'}</button>;
}
