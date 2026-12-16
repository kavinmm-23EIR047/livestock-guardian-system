'use client';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useToast } from './providers';
import { tr, trMessage } from '@/lib/i18n';

/** Returns [connected, number of updates so far]. Keeps every screen current: refreshes only the queries that depend on what changed, at most every 2 seconds. */
export function useLive(enabled) {
  const qc = useQueryClient();
  const toast = useToast();
  const [connected, setConnected] = useState(false);
  const [updates, setUpdates] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const socket = io({ path: '/live' });
    const dirty = new Set();
    let timer = null;
    const flush = () => {
      timer = null;
      const cols = [...dirty];
      dirty.clear();
      setUpdates((n) => n + 1);
      qc.invalidateQueries({ predicate: (q) => q.meta?.cols?.some((c) => cols.includes(c)) });
    };
    socket.on('connect', () => { setConnected(true); qc.invalidateQueries({ predicate: (q) => Boolean(q.meta?.cols?.length) }); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('change', (cols) => { cols.forEach((c) => dirty.add(c)); timer ??= setTimeout(flush, 2000); });
    socket.on('alert', (a) => { if (a.priority === 'Critical' || a.priority === 'High') toast(`${tr(a.priority)}: ${trMessage(a.message)}`, 'bad'); });
    return () => { clearTimeout(timer); socket.disconnect(); };
  }, [enabled, qc, toast]);
  return [connected, updates];
}
