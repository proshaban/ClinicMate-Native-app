import { keepPreviousData, QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api, apiPage, getToken, onTokenChange, type Paged, type Query, withQuery } from './api';
import { toast } from './native';
import type { Me } from './types';

type Options = { enabled?: boolean; refetchInterval?: number | false };

export const useApi = <T>(path: string, options: Options = {}) =>
  useQuery({ queryKey: [path], queryFn: () => api<T>('GET', path), ...options });

/** A long list, a page at a time as one scrolls. */
export const useApiList = <T>(path: string, query: Query, options: Options = {}) =>
  useInfiniteQuery({
    queryKey: ['list', withQuery(path, query)],
    queryFn: ({ pageParam }) => apiPage<T>(withQuery(path, { ...query, page: pageParam })),
    initialPageParam: 1,
    getNextPageParam: ({ pagination: { page, pages } }: Paged<T>) => (page < pages ? page + 1 : undefined),
    placeholderData: keepPreviousData, // no flicker while filtering
    ...options,
  });

export const refreshAll = (client: QueryClient) => void client.invalidateQueries();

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
  const { data } = useApi<Me>('/api/auth/me');
  const can = (...wanted: string[]) => wanted.every(p => data?.permissions.includes(p));
  return { me: data, can };
}
