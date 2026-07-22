import { useCallback, useEffect, useState } from 'react';
import { taskApi } from '@/api/task';
import { mapTaskToQueueItem, type QueueDisplayItem } from '@/features/tasks/task-display';

export function useTaskQueue(limit?: number) {
  const [items, setItems] = useState<QueueDisplayItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { items: tasks } = await taskApi.list({ pageSize: limit ?? 50 });
      const mapped = tasks.map((task) => mapTaskToQueueItem(task));
      setItems(limit ? mapped.slice(0, limit) : mapped);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onChanged = () => void refresh();
    window.addEventListener('shopagent:tasks-changed', onChanged);
    return () => window.removeEventListener('shopagent:tasks-changed', onChanged);
  }, [refresh]);

  useEffect(() => {
    const hasActive = items.some((item) => item.status === 'generating');
    if (!hasActive) return;

    const timer = window.setInterval(() => void refresh(), 3000);
    return () => window.clearInterval(timer);
  }, [items, refresh]);

  const cancelTask = useCallback(
    async (taskId: string) => {
      await taskApi.cancel(taskId);
      window.dispatchEvent(new CustomEvent('shopagent:tasks-changed'));
      await refresh();
    },
    [refresh],
  );

  return { items, loading, refresh, cancelTask };
}
