import { dehydrate, hydrate, type InfiniteData, QueryClient } from '@tanstack/react-query';
import Native from '../native/NativeClinic';
import { getToken } from './api';

/**
 * What the app shows at once when it opens, until the server has answered. The
 * Android side keeps it encrypted, for a day at most and only until logout.
 * Never transcripts or settings.
 */

const KEPT_MS = 24 * 3600_000;
/** The number the dialer called last */
export const DIALLED = 'dialled';
const KEPT = new Set(['/api/auth/me', '/api/dashboard', DIALLED]);
/** These only without filters */
const LISTS = new Set(['/api/patients', '/api/calls']);

export function loadCache(client: QueryClient): void {
  if (!getToken()) return;
  try {
    const saved = Native.getCache();
    if (saved) hydrate(client, JSON.parse(saved));
  } catch {
    // Unreadable: everything is simply fetched
  }
}

export function saveCache(client: QueryClient): void {
  if (!getToken()) return;
  const state = dehydrate(client, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: ({ queryKey: [first, path], state: s }) =>
      s.status === 'success' && s.dataUpdatedAt > Date.now() - KEPT_MS && (first === 'list' ? LISTS.has(String(path)) : KEPT.has(String(first))),
  });
  const queries = state.queries.map(q => {
    if (q.queryKey[0] !== 'list') return q;
    const { pages, pageParams } = q.state.data as InfiniteData<unknown>;
    return { ...q, state: { ...q.state, data: { pages: pages.slice(0, 1), pageParams: pageParams.slice(0, 1) } } };
  });
  Native.setCache(JSON.stringify({ mutations: [], queries }));
}
