import { useCallback, useEffect, useMemo } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import type { GenerationTask } from '@/types/domain';
import { useGenerate } from './useGenerate';
import { useModels } from './useModels';
import { useQuote } from './useQuote';
import { usePersistentFeatureState } from './useFeatureParameters';

interface UseGenerationFormOptions {
  featureCode: string;
  parameterScopeCode?: string;
  defaultModelCode?: string;
  buildQuotePayload: () => Record<string, unknown> | null;
  buildInput: () => Record<string, unknown>;
  onSuccess?: (task: GenerationTask) => void;
}

export function useGenerationForm({
  featureCode,
  parameterScopeCode = featureCode,
  defaultModelCode = 'gpt-image-2',
  buildQuotePayload,
  buildInput,
  onSuccess,
}: UseGenerationFormOptions) {
  const { refreshProfile } = useAuth();
  const { models, loading: modelsLoading, error: modelsError } = useModels(featureCode);
  const [modelCode, setModelCode] = usePersistentFeatureState(
    parameterScopeCode,
    'modelCode',
    defaultModelCode,
  );

  useEffect(() => {
    if (models.length > 0 && !models.some((model) => model.modelId === modelCode)) {
      setModelCode(models[0].modelId);
    }
  }, [models, modelCode, setModelCode]);

  const quotePayload = useMemo(() => {
    const quoteParameters = buildQuotePayload();
    if (!quoteParameters || !models.some((model) => model.modelId === modelCode)) {
      return null;
    }
    return { featureCode, modelCode, input: buildInput() };
  }, [buildInput, buildQuotePayload, featureCode, modelCode, models]);
  const { quote, loading: quoting, error: quoteError } = useQuote(quotePayload);

  const handleTerminal = useCallback(
    (task: GenerationTask) => {
      if (task.status === 'succeeded') {
        void refreshProfile();
      }
      onSuccess?.(task);
    },
    [onSuccess, refreshProfile],
  );

  const { generate, generating, error, activeTask, reset } = useGenerate({
    featureCode,
    modelCode,
    buildInput,
    getQuoteId: () => quote?.quoteId ?? null,
    onTerminal: handleTerminal,
  });

  const isRunning =
    generating || ['created', 'queued', 'running'].includes(activeTask?.status ?? '');

  return {
    models,
    modelsLoading,
    modelCode,
    setModelCode,
    quote,
    quoting,
    generate,
    generating: isRunning,
    error:
      error ||
      modelsError ||
      quoteError ||
      (!modelsLoading && models.length === 0
        ? 'No generation model is currently available for this feature.'
        : null),
    activeTask,
    reset,
    canGenerate: !!quotePayload && !!quote && models.length > 0,
  };
}
