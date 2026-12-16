'use client';
import { useState } from 'react';
import { useSession } from '@/components/providers';
import { Badge, PageHead } from '@/components/ui';
import { Collection, RecordForm } from '@/components/collection';
import { Tabbed } from '@/components/tabbed';
import { tr } from '@/lib/i18n';

function Stock() {
  const { can } = useSession();
  const [move, setMove] = useState(null);
  const start = (i, direction) => setMove({ itemId: i.id, direction, unitCost: i.unitCost, supplierId: i.supplierId });
  return (
    <>
      <Collection name="inventory" extra={[{ label: 'Level', render: (i) => <Badge tone={i.low ? 'bad' : 'good'}>{i.low ? tr('Low stock') : tr('Enough')}</Badge> }]}
        actions={can('inventory', 'w') ? (i) => ['Stock in', 'Stock out'].map((d) => <button key={d} className="btn btn-small" onClick={() => start(i, d)}>{tr(d)}</button>) : undefined} />
      {move && <RecordForm name="stockMovements" initial={move} onClose={() => setMove(null)} />}
    </>
  );
}

export default function Inventory() {
  return (
    <>
      <PageHead title={tr('Feed and inventory')} />
      <Tabbed tabs={[
        ['stock', 'Stock items', () => <Stock />],
        ['movements', 'Stock in and out', () => <Collection name="stockMovements" />],
        ['suppliers', 'Suppliers', () => <Collection name="suppliers" />],
      ]} />
    </>
  );
}
