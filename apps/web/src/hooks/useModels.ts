import { useEffect, useMemo, useState } from 'react';
import { modelsApi } from '@/api/models';
import type { ModelCapability } from '@/types/domain';

export function useModels(featureCode: string) {
  const [models, setModels] = useState<ModelCapability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void modelsApi
      .listByFeature(featureCode)
      .then((items) => {
        if (!cancelled) setModels(items);
      })
      .catch((err) => {
        if (!cancelled) {
          setModels([]);
          setError(err instanceof Error ? err.message : 'Failed to load models');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [featureCode]);

  const enabledModels = useMemo(
    () => models.filter((model) => model.enabled),
    [models],
  );

  return { models: enabledModels, allModels: models, loading, error };
}
