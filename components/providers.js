'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, X } from 'lucide-react';
import { api } from '@/lib/api';
import { can } from '@/shared/roles';
import { LanguageProvider } from './language';
import { tr, trMessage } from '@/lib/i18n';

const Toast = createContext(() => {});
export const useToast = () => useContext(Toast);

function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const drop = useCallback((id) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback((message, kind = 'ok') => {
    const id = Math.random();
    setItems((l) => [...l.slice(-3), { id, message: trMessage(message), kind }]);
    setTimeout(() => drop(id), kind === 'ok' ? 4000 : 8000);
  }, [drop]);
  return (
    <Toast.Provider value={push}>
      {children}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-[2000] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 no-print">
        {items.map((t) => (
          <div key={t.id} className="flex items-start gap-3 rounded-xl bg-navy p-3 text-white shadow-lg">
            {t.kind === 'ok' ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#6fd6a0]" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-tag" />}
            <p className="flex-1">{t.message}</p>
            <button aria-label={tr('Dismiss')} onClick={() => drop(t.id)}><X className="size-5 text-navy-3" /></button>
          </div>
        ))}
      </div>
    </Toast.Provider>
  );
}

const Session = createContext(null);
export const useSession = () => useContext(Session);

function SessionProvider({ children }) {
  const qc = useQueryClient();
  const { data: user, isPending, error } = useQuery({
    queryKey: ['me'], staleTime: 5 * 60e3, refetchInterval: false, retry: (n, e) => e.status !== 401 && n < 3,
    queryFn: () => api.get('/auth/me').catch((e) => { if (e.status === 401) return null; throw e; }),
  });
  const [farm, setFarmState] = useState('');
  useEffect(() => { setFarmState(localStorage.getItem('lgs-farm') || ''); }, []);

  const value = useMemo(() => {
    const setFarm = (id) => { localStorage.setItem('lgs-farm', id); setFarmState(id); };
    // Another account must never see anything cached for this one.
    const setUser = (next) => { qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }); qc.setQueryData(['me'], next); };
    return {
      user, loading: isPending, error, farm, setFarm, setUser,
      demo: user?.tenant?.mode === 'demo',
      // The sample customer login: shows the sample farm without demo or simulated labels.
      showcase: Boolean(user?.showcase),
      can: (module, level) => Boolean(user) && can(user.role, module, level),
      logout: async () => {
        await api.post('/auth/logout').catch(() => {});
        localStorage.removeItem('lgs-farm');
        window.location.href = '/login';
      },
    };
  }, [user, isPending, error, farm, qc]);
  return <Session.Provider value={value}>{children}</Session.Provider>;
}

export default function Providers({ children }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 10e3, refetchInterval: 60e3, retry: (n, e) => !(e.status >= 400 && e.status < 500) && n < 2 } },
  }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider><SessionProvider><LanguageProvider>{children}</LanguageProvider></SessionProvider></ToastProvider>
    </QueryClientProvider>
  );
}
