'use client';
import Link from 'next/link';
import { LanguagePicker } from '@/components/language';
import { tr } from '@/lib/i18n';
export default function AuthLayout({ children }) {
  return (
    <main className="site grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-navy p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <p className="font-cond text-2xl font-semibold">{tr('Livestock Guardian')}</p>
        <div className="flex justify-center" aria-hidden="true">
          <svg viewBox="0 0 320 400" className="h-[46vh]">
            <path d="M118 12h84a26 26 0 0 1 26 26v52c0 14 8 24 20 34l34 30c14 12 22 28 22 46v150a38 38 0 0 1-38 38H54a38 38 0 0 1-38-38V200c0-18 8-34 22-46l34-30c12-10 20-20 20-34V38a26 26 0 0 1 26-26z" fill="#f7c52b" />
            <circle cx="160" cy="66" r="22" fill="#0b1f3a" />
            <text x="160" y="262" textAnchor="middle" fill="#0b1f3a" fontSize="76" fontWeight="600" fontFamily="'Figtree Variable'">C-0042</text>
            <path d="M52 324h62l16-30 28 56 22-44 12 18h76" fill="none" stroke="#0b1f3a" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <p className="max-w-[44ch] text-lg text-navy-3">{tr("Temperature, heart rate and position of every animal, stored in your farm's own cloud.")}</p>
      </div>
      <div className="relative flex items-center justify-center bg-white px-5 pb-10 pt-20">
        <div className="absolute inset-x-5 top-4 flex items-center justify-between"><Link href="/" className="font-semibold text-navy underline-offset-2 hover:underline">{tr('Home')}</Link><LanguagePicker /></div>
        <div className="w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}
