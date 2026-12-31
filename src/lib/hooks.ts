import { NavigationContext } from '@react-navigation/native';
import {
  focusManager, type InfiniteData, keepPreviousData, type Query as Cached, QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { api, apiPage, getToken, onTokenChange, type Paged, type Query, withQuery } from './api';
import { toast, useCalls } from './native';
import type { Me } from './types';

/** How often a page with calls on it asks again while it is on screen. */
export const REFRESH_MS = 60_000;

const MINUTE = 60_000;
/** These change rarely, and saving them here fetches them again anyway. */
const RARELY = /^\/api\/(doctors|roles|team|settings)\b/;
/** Free times have to be right. */
const freshFor = (path: string) => (path.includes('/slots?') ? 5000 : RARELY.test(path) ? 10 * MINUTE : MINUTE);

/** Whether the page this is on is the one in front. Outside of pages: always. */
function useInFront(): boolean {
  const page = useContext(NavigationContext);
  const subscribe = useCallback(
    (changed: () => void) => {
      const stop = [page?.addListener('focus', changed), page?.addListener('blur', changed)];
      return () => stop.forEach(s => s?.());
    },
    [page],
  );
  return useSyncExternalStore(subscribe, () => page?.isFocused() ?? true);
}

type Options<T> = { enabled?: boolean; refetchInterval?: number | ((data: T | undefined) => number | false) };

/** Pages behind the one in front keep what they show, and ask for nothing. */
export function useApi<T>(path: string, { enabled, refetchInterval: every }: Options<T> = {}) {
  const subscribed = useInFront();
  return useQuery({
    queryKey: [path],
    queryFn: () => api<T>('GET', path),
    staleTime: freshFor(path),
    refetchInterval: typeof every === 'function' ? ({ state }) => every(state.data) : every,
    enabled,
    subscribed,
  });
}

/** One page of it is quick to fetch again. A list scrolled far is not, so that waits for longer. */
const mayRefresh = ({ state }: Cached<any, any, any, any>) =>
  state.isInvalidated || Date.now() - state.dataUpdatedAt > 10 * MINUTE || ((state.data as InfiniteData<unknown> | undefined)?.pages.length ?? 0) < 2;

/** A long list, a page at a time as one scrolls. */
export function useApiList<T>(path: string, query: Query, { refetchInterval: every }: { refetchInterval?: number } = {}) {
  const subscribed = useInFront();
  return useInfiniteQuery({
    queryKey: ['list', withQuery(path, query)],
    queryFn: ({ pageParam }) => apiPage<T>(withQuery(path, { ...query, page: pageParam })),
    initialPageParam: 1,
    getNextPageParam: ({ pagination: { page, pages } }: Paged<T>) => (page < pages ? page + 1 : undefined),
    placeholderData: keepPreviousData, // no flicker while filtering
    staleTime: MINUTE,
    refetchInterval: every && (q => ((q.state.data?.pages.length ?? 0) < 2 ? every : false)),
    refetchOnMount: mayRefresh,
    refetchOnWindowFocus: mayRefresh,
    refetchOnReconnect: mayRefresh,
    subscribed,
  });
}

export const refreshAll = (client: QueryClient) => void client.invalidateQueries();

/** A call that starts or ends changes what the pages show. */
export function useRefreshAfterCalls(): void {
  const client = useQueryClient();
  const { call, rings } = useCalls();
  const now = `${call ? 'call' : ''}${rings.length}`;
  const before = useRef(now);
  useEffect(() => {
    if (before.current === now) return;
    // The server needs a moment to write the call down
    const timer = setTimeout(() => {
      before.current = now;
      void client.invalidateQueries({
        predicate: q => !RARELY.test(String(q.queryKey[0])) && (q.queryKey[0] !== 'list' || mayRefresh(q)),
        refetchType: focusManager.isFocused() ? 'active' : 'none', // otherwise when the app is opened again
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [client, now]);
}

/** A change on the server. Everything on screen is fetched again afterwards. */
export function useAction<Input = void, Output = unknown>(
  run: (input: Input) => Promise<Output>,
  options: { success?: string; onDone?: (output: Output, input: Input) => void } = {},
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (output, input) => {
      if (options.success) toast(options.success);
      options.onDone?.(output, input);
      refreshAll(client);
    },
    onError: err => toast(err.message),
  });
}

export const useToken = () => useSyncExternalStore(onTokenChange, getToken);

/** The signed-in person. Screens behind the login can rely on it being loaded. */
export function useMe() {
  const { data } = useQuery({ queryKey: ['/api/auth/me'], queryFn: () => api<Me>('GET', '/api/auth/me'), staleTime: MINUTE, refetchOnMount: false });
  const can = (...wanted: string[]) => wanted.every(p => data?.permissions.includes(p));
  return { me: data, can };
}
