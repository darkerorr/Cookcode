import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page } from '@cookcode/github';
import { ProviderError } from '@cookcode/shared';

export interface Paged<T> {
  items: T[];
  loading: boolean;
  error: ProviderError | null;
  hasMore: boolean;
  loadMore(): void;
  reload(): void;
}

/**
 * Loads a GitHub list page by page. Requests are aborted when the inputs
 * change or the view unmounts; a stale response never overwrites a newer one.
 */
export function usePaged<T>(fetchPage: (page: number, signal: AbortSignal) => Promise<Page<T>>, deps: unknown[]): Paged<T> {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<number | undefined>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ProviderError | null>(null);
  const [generation, setGeneration] = useState(0);
  const controller = useRef<AbortController | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fetcher = useCallback(fetchPage, deps);

  const load = useCallback(
    async (page: number, reset: boolean) => {
      controller.current?.abort();
      const c = new AbortController();
      controller.current = c;
      setLoading(true);
      setError(null);
      try {
        const res = await fetcher(page, c.signal);
        if (c.signal.aborted) return;
        setItems(prev => (reset ? res.items : [...prev, ...res.items]));
        setNext(res.nextPage);
      } catch (e) {
        if (c.signal.aborted) return;
        setError(e instanceof ProviderError ? e : new ProviderError({ kind: 'unknown', message: String(e) }));
      } finally {
        if (!c.signal.aborted) setLoading(false);
      }
    },
    [fetcher],
  );

  useEffect(() => {
    setItems([]);
    setNext(1);
    void load(1, true);
    return () => controller.current?.abort();
  }, [load, generation]);

  return {
    items,
    loading,
    error,
    hasMore: next !== undefined && !loading && items.length > 0,
    loadMore: () => {
      if (next !== undefined && !loading) void load(next, false);
    },
    reload: () => setGeneration(g => g + 1),
  };
}
