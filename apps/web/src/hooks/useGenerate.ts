import { useCallback, useEffect, useMemo, useState } from 'react';
import { taskApi } from '@/api/task';
import type { GenerationTask } from '@/types/domain';
import { useTaskPolling } from './useTaskPolling';
import { useAuth } from '@/features/auth/AuthProvider';

const CLEARED_TASK_MARKER = '__cleared__';

interface UseGenerateOptions {
  featureCode: string;
  modelCode: string;
  buildInput: () => Record<string, unknown>;
  getQuoteId: () => string | null;
  onTerminal?: (task: GenerationTask) => void;
}

export function useGenerate({
  featureCode,
  modelCode,
  buildInput,
  getQuoteId,
  onTerminal,
}: UseGenerateOptions) {
  const { user } = useAuth();
  const storageKey = useMemo(
    () => `shopagent:last-task:${user?.id ?? 'anonymous'}:${featureCode}`,
    [featureCode, user?.id],
  );
  const legacyStorageKey = `shopagent:active-task:${featureCode}`;
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const persisted = window.localStorage.getItem(storageKey);
    if (persisted === CLEARED_TASK_MARKER) return null;
    if (persisted) return persisted;

    const legacyTaskId = window.sessionStorage.getItem(legacyStorageKey);
    if (legacyTaskId) {
      window.localStorage.setItem(storageKey, legacyTaskId);
      window.sessionStorage.removeItem(legacyStorageKey);
    }
    return legacyTaskId;
  });

  useEffect(() => {
    if (window.localStorage.getItem(storageKey) !== null) return;

    let cancelled = false;
    void taskApi
      .list({ page: 1, pageSize: 100 })
      .then(({ items }) => {
        if (cancelled || window.localStorage.getItem(storageKey) !== null) return;
        const latest = items.find((task) => task.type === featureCode);
        if (!latest) return;
        window.localStorage.setItem(storageKey, latest.id);
        setActiveTaskId(latest.id);
      })
      .catch(() => {
        // A missing historical preview must not block creating a new task.
      });

    return () => {
      cancelled = true;
    };
  }, [featureCode, storageKey]);

  const { task: activeTask, polling } = useTaskPolling(activeTaskId, {
    onTerminal: (task) => {
      setGenerating(false);
      window.localStorage.setItem(storageKey, task.id);
      onTerminal?.(task);
      window.dispatchEvent(new CustomEvent('shopagent:tasks-changed'));
    },
  });

  const generate = useCallback(async () => {
    const quoteId = getQuoteId();
    if (!quoteId) {
      setError('Quote expired. Please wait for pricing to refresh.');
      return;
    }

    setGenerating(true);
    setError(null);

    try {
      const created = await taskApi.create({
        featureCode,
        modelCode,
        quoteId,
        input: buildInput(),
      });
      setActiveTaskId(created.id);
      window.localStorage.setItem(storageKey, created.id);
      window.sessionStorage.removeItem(legacyStorageKey);
      window.dispatchEvent(new CustomEvent('shopagent:tasks-changed'));
    } catch (err) {
      setGenerating(false);
      setError(err instanceof Error ? err.message : 'Failed to create task');
    }
  }, [buildInput, featureCode, getQuoteId, legacyStorageKey, modelCode, storageKey]);

  const reset = useCallback(() => {
    setActiveTaskId(null);
    setGenerating(false);
    setError(null);
    window.localStorage.setItem(storageKey, CLEARED_TASK_MARKER);
    window.sessionStorage.removeItem(legacyStorageKey);
  }, [legacyStorageKey, storageKey]);

  return {
    generate,
    generating: generating || polling,
    error,
    activeTask,
    activeTaskId,
    reset,
  };
}
