import { useCallback, useEffect, useState } from 'react';
import { contentApi, type ExploreItem } from '@/api/content';

export function useExploreFeed() {
  const [items, setItems] = useState<ExploreItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { items: next } = await contentApi.listExplore();
      setItems(next);
    } catch (reason) {
      setItems([]);
      setError(reason instanceof Error ? reason.message : 'Explore feed unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { items, loading, error, refresh };
}
