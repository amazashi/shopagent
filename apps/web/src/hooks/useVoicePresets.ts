import { useCallback, useEffect, useState } from 'react';
import { contentApi, type VoicePreset } from '@/api/content';

export function useVoicePresets() {
  const [items, setItems] = useState<VoicePreset[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { items: next } = await contentApi.listVoicePresets();
      setItems(next);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const getNameById = useCallback(
    (id: string) => items.find((item) => item.id === id)?.name ?? items[0]?.name ?? '',
    [items],
  );

  const resolveIdByName = useCallback(
    (name: string | undefined) => {
      if (!name) return null;
      return items.find((item) => item.name === name)?.id ?? null;
    },
    [items],
  );

  return { items, loading, refresh, getNameById, resolveIdByName };
}
