import { useEffect, useRef, useState } from 'react';
import { taskApi } from '@/api/task';
import type { Quote } from '@/types/domain';

export function useQuote(payload: Record<string, unknown> | null, debounceMs = 400) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!payload) {
      setQuote(null);
      setError(null);
      setLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      void taskApi
        .quote(payload)
        .then((next) => {
          if (requestId !== requestIdRef.current) return;
          setQuote(next);
        })
        .catch((err) => {
          if (requestId !== requestIdRef.current) return;
          setQuote(null);
          setError(err instanceof Error ? err.message : 'Quote failed');
        })
        .finally(() => {
          if (requestId !== requestIdRef.current) return;
          setLoading(false);
        });
    }, debounceMs);

    return () => window.clearTimeout(timer);
  }, [payload, debounceMs]);

  return { quote, loading, error };
}
