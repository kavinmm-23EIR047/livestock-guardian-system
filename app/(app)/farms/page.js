'use client';
import { PageHead } from '@/components/ui';
import { Collection } from '@/components/collection';
import { Tabbed } from '@/components/tabbed';
import { tr } from '@/lib/i18n';

export default function Farms() {
  return (
    <>
      <PageHead title={tr('Farm and shed management')} />
      <Tabbed tabs={[
        ['farms', 'Farms', () => <Collection name="farms" />],
        ['sheds', 'Sheds', () => <Collection name="sheds" />],
        ['groups', 'Cattle groups', () => <Collection name="groups" />],
      ]} />
    </>
  );
}
