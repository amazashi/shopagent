import { useCallback, useEffect, useState } from 'react';
import { assetsApi, type LibraryAsset } from '@/api/assets';

export function useAssetLibrary(kind: 'avatar' | 'voice') {
  const [items, setItems] = useState<LibraryAsset[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { items: next } = await assetsApi.list({ kind });
      setItems(next);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const changed = () => void refresh();
    window.addEventListener('shopagent:assets-changed', changed);
    return () => window.removeEventListener('shopagent:assets-changed', changed);
  }, [refresh]);

  const getById = useCallback(
    (id: string) => items.find((item) => item.id === id && item.status === 'ready') ?? null,
    [items],
  );

  const getNameById = useCallback(
    (id: string) => getById(id)?.name ?? null,
    [getById],
  );

  const removeItem = useCallback(async (id: string) => {
    await assetsApi.delete(id);
    window.dispatchEvent(new CustomEvent('shopagent:assets-changed'));
    await refresh();
  }, [refresh]);

  return { items, loading, refresh, removeItem, getById, getNameById };
}
