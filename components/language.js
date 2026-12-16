'use client';
import { createContext, Fragment, useCallback, useContext, useEffect, useState } from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGES, loadLanguage, STORAGE_KEY, tr } from '@/lib/i18n';

const Language = createContext({ code: 'en', choose: () => {} });

/** Redraws everything below it when the language changes. */
export function LanguageProvider({ children }) {
  const [code, setCode] = useState('en');
  const choose = useCallback(async (next) => {
    try {
      const loaded = await loadLanguage(next);
      document.documentElement.lang = loaded;
      localStorage.setItem(STORAGE_KEY, loaded);
      setCode(loaded);
    } catch (e) { console.warn('Language could not be loaded:', e.message); }
  }, []);
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    const done = () => { delete document.documentElement.dataset.wait; };
    if (saved && saved !== 'en') choose(saved).finally(done); else done();
  }, [choose]);
  return <Language.Provider value={{ code, choose }}><Fragment key={code}>{children}</Fragment></Language.Provider>;
}

export function LanguagePicker({ className = '' }) {
  const { code, choose } = useContext(Language);
  return (
    <label className={`relative inline-flex items-center text-navy ${className}`}>
      <span className="sr-only">{tr('Language')}</span>
      <Languages className="pointer-events-none absolute left-2.5 size-4" aria-hidden="true" />
      <select className="h-10 cursor-pointer rounded-xl border border-line bg-white pl-8 pr-2 text-sm font-medium" value={code} onChange={(e) => choose(e.target.value)}>
        {LANGUAGES.map(([c, name]) => <option key={c} value={c} lang={c}>{name}</option>)}
      </select>
    </label>
  );
}
