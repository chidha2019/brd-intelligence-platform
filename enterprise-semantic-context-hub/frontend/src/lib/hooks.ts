import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, patch, post } from './api';

export function useApiQuery<T>(key: string[], path: string, enabled = true) {
  return useQuery<T>({
    queryKey: key,
    queryFn: () => api<T>(path),
    enabled,
    refetchInterval: 15000,
    retry: 1,
  });
}

export function useApiMutation<T, P>(
  path: string | ((payload: P) => string),
  options: {
    method?: 'POST' | 'PATCH';
    invalidate?: string[][];
    onSuccess?: (result: T) => void;
    body?: (payload: P) => unknown;
  } = {},
) {
  const queryClient = useQueryClient();
  return useMutation<T, Error, P>({
    mutationFn: (payload) => {
      const endpoint = typeof path === 'function' ? path(payload) : path;
      const body = options.body ? options.body(payload) : payload;
      return options.method === 'PATCH' ? patch<T>(endpoint, body) : post<T>(endpoint, body);
    },
    onSuccess: async (result) => {
      await Promise.all(
        (options.invalidate || []).map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      options.onSuccess?.(result);
    },
  });
}
