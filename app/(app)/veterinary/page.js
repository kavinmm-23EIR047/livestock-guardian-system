'use client';
import { PageHead } from '@/components/ui';
import { Collection } from '@/components/collection';
import { Tabbed } from '@/components/tabbed';
import { tr } from '@/lib/i18n';

export default function Veterinary() {
  return (
    <>
      <PageHead title={tr('Veterinary management')} />
      <Tabbed tabs={[
        ['records', 'Treatment records', () => <Collection name="medicalRecords" />],
        ['appointments', 'Appointments and visits', () => <Collection name="appointments" />],
        ['doctors', 'Doctors', () => <Collection name="vets" />],
      ]} />
    </>
  );
}
