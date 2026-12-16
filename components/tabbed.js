'use client';
import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Spinner, Tabs } from './ui';

/** Tabs kept in the address bar so sidebar links and the back button work. tabs: [key, label, render] */
function Inner({ tabs }) {
  const router = useRouter();
  const path = usePathname();
  const list = tabs.filter(Boolean);
  const wanted = useSearchParams().get('tab');
  const current = list.find(([k]) => k === wanted) || list[0];
  return (
    <>
      <Tabs tabs={list} value={current[0]} onChange={(k) => router.replace(`${path}?tab=${k}`, { scroll: false })} />
      <div key={current[0]}>{current[2]()}</div>
    </>
  );
}
export const Tabbed = (props) => <Suspense fallback={<Spinner />}><Inner {...props} /></Suspense>;
