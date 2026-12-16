import axios from 'axios';
import { useQuery } from '@tanstack/react-query';

export const api = axios.create({ baseURL: '/api' });

api.interceptors.response.use((r) => r.data, (e) => {
  const data = e.response?.data;
  const err = new Error(data?.error || (e.response ? 'Something went wrong on the server. Try again.' : 'No connection to the server. Check your internet and try again.'));
  err.status = e.response?.status;
  err.code = data?.code;
  return Promise.reject(err);
});

/** GET with cache. `cols` names the collections it depends on, so live updates know what to refresh. */
export function useApi(url, { params, cols = [], ...options } = {}) {
  return useQuery({ queryKey: [url, params], queryFn: () => api.get(url, { params }), meta: { cols }, ...options });
}

export const LOOKUP_COLS = ['farms', 'sheds', 'groups', 'animals', 'vets', 'employees', 'suppliers', 'inventory'];
export function useLookups() {
  const { data } = useApi('/lookups', { cols: LOOKUP_COLS, staleTime: 60e3 });
  return {
    lookups: data || {},
    labelOf: (col, id) => data?.[col]?.find((x) => x.id === id)?.label || '',
    find: (col, id) => data?.[col]?.find((x) => x.id === id),
  };
}
