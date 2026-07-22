import { useEffect, useRef, useState } from 'react';
import { taskApi } from '@/api/task';
import type { GenerationTask } from '@/types/domain';

const TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);

interface UseTaskPollingOptions {
  intervalMs?: number;
  maxIntervalMs?: number;
  maxConsecutiveErrors?: number;
  onUpdate?: (task: GenerationTask) => void;
  onTerminal?: (task: GenerationTask) => void;
}

export function useTaskPolling(taskId: string | null, options: UseTaskPollingOptions = {}) {
  const {
    intervalMs = 3000,
    maxIntervalMs = 12000,
    maxConsecutiveErrors = 5,
    onUpdate,
    onTerminal,
  } = options;
  const [task, setTask] = useState<GenerationTask | null>(null);
  const [polling, setPolling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const delayRef = useRef(intervalMs);
  const callbacksRef = useRef({ onUpdate, onTerminal });

  useEffect(() => {
    callbacksRef.current = { onUpdate, onTerminal };
  }, [onUpdate, onTerminal]);

  useEffect(() => {
    if (!taskId) {
      setTask(null);
      setPolling(false);
      setError(null);
      delayRef.current = intervalMs;
      return;
    }

    let cancelled = false;
    let timer: number | undefined;
    let consecutiveErrors = 0;
    const controller = new AbortController();
    delayRef.current = intervalMs;
    setPolling(true);
    setError(null);

    const poll = async () => {
      try {
        const next = await taskApi.getById(taskId, controller.signal);
        if (cancelled) return;

        consecutiveErrors = 0;
        setError(null);
        setTask(next);
        callbacksRef.current.onUpdate?.(next);

        if (TERMINAL_STATUSES.has(next.status)) {
          setPolling(false);
          callbacksRef.current.onTerminal?.(next);
          return;
        }

        delayRef.current = Math.min(delayRef.current + intervalMs, maxIntervalMs);
        timer = window.setTimeout(() => void poll(), delayRef.current);
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        consecutiveErrors += 1;
        setError(err instanceof Error ? err.message : 'Polling failed');
        if (consecutiveErrors >= maxConsecutiveErrors) {
          setPolling(false);
          return;
        }
        delayRef.current = Math.min(delayRef.current + intervalMs, maxIntervalMs);
        timer = window.setTimeout(() => void poll(), delayRef.current);
      }
    };

    void poll();

    return () => {
      cancelled = true;
      controller.abort();
      if (timer) window.clearTimeout(timer);
      setPolling(false);
    };
  }, [taskId, intervalMs, maxIntervalMs, maxConsecutiveErrors]);

  return { task, polling, error };
}
