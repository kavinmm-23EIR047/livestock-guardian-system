'use client';
import dynamic from 'next/dynamic';
import { Spinner } from './ui';
import { tr } from '@/lib/i18n';

export const FarmMap = dynamic(() => import('./farm-map'), { ssr: false, loading: () => <Spinner label={tr('Loading map')} /> });

export function MapKey() {
  const dot = (color, label) => <span key={label} className="inline-flex items-center gap-1.5"><span className="size-3 rounded-full border-2 border-navy" style={{ background: color }} />{tr(label)}</span>;
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">
      {[['#F7C52B', 'Normal'], ['#C77700', 'Sick'], ['#B42318', 'Missing or outside'], ['#7A899C', 'Device offline']].map(([c, l]) => dot(c, l))}
    </div>
  );
}
