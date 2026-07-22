import { useCallback, useEffect, useMemo, useState } from 'react';
import { contentApi, type GalleryItem } from '@/api/content';

export function useGalleryLibrary(activeTab: 'All' | 'Role' | 'Other') {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const { items: next } = await contentApi.listGallery();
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

  const filteredItems = useMemo(() => {
    if (activeTab === 'All') return items;
    if (activeTab === 'Role') return items.filter((item) => item.category === 'role');
    return items.filter((item) => item.category === 'other');
  }, [activeTab, items]);

  const removeItem = useCallback(
    async (id: string) => {
      await contentApi.deleteGalleryItem(id);
      await refresh();
    },
    [refresh],
  );

  const addItem = useCallback(
    async (assetId: string, category: 'role' | 'other') => {
      await contentApi.addGalleryItem({ assetId, category });
      await refresh();
    },
    [refresh],
  );

  return { items: filteredItems, loading, refresh, removeItem, addItem };
}
