import { useCallback, useEffect, useState } from 'react';
import { contentApi, type HubFeature } from '@/api/content';
import { getEcommerceHubFeatures } from '@/data/ecommerceHub';

/**
 * Ecommerce hub cards. Prefers `/content/hub` when API exists;
 * falls back to static catalog so Create Video/Image never renders empty
 * when Mock is off and backend content module is not implemented.
 */
export function useEcommerceHub(category: 'video' | 'image') {
  const [items, setItems] = useState<HubFeature[]>(() => getEcommerceHubFeatures(category));
  const [loading, setLoading] = useState(true);
  const [fromApi, setFromApi] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const fallback = getEcommerceHubFeatures(category);
    try {
      const { items: next } = await contentApi.listHubFeatures(category);
      if (Array.isArray(next) && next.length > 0) {
        setItems(next);
        setFromApi(true);
      } else {
        setItems(fallback);
        setFromApi(false);
      }
    } catch {
      setItems(fallback);
      setFromApi(false);
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { items, loading, fromApi, refresh };
}
