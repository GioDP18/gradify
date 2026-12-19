import { MutationCache, QueryClient } from '@tanstack/react-query';

export function createQueryClient() {
  const client = new QueryClient({
    // A change whose answer never arrived may still have been saved: reload what is on screen,
    // so the page shows what really happened instead of looking as if nothing did.
    mutationCache: new MutationCache({
      onError: (error) => {
        if (error?.unconfirmed) client.invalidateQueries();
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // Retry transient failures once; never retry client errors (4xx).
        retry: (failureCount, error) => failureCount < 1 && !(error?.status >= 400 && error?.status < 500),
      },
      mutations: { retry: false },
    },
  });
  return client;
}
