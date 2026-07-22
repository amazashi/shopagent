import { Check, ChevronLeft, Clock3, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { taskApi } from '@/api/task';
import type { GenerationTask, TaskStepItem } from '@/types/domain';
import { useI18n } from '@/i18n/context';

const TERMINAL = new Set(['succeeded', 'failed', 'cancelled']);

function StepIcon({ status }: { status: string }) {
  if (status === 'succeeded') return <Check size={16} />;
  if (status === 'failed') return <X size={16} />;
  if (status === 'running') return <LoaderCircle size={16} className="ws-queue-spinner" />;
  return <Clock3 size={15} />;
}

function formatTime(value?: string) {
  return value ? new Date(value).toLocaleString() : '—';
}

export function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const navigate = useNavigate();
  const { locale } = useI18n();
  const zh = locale === 'zh';
  const [task, setTask] = useState<GenerationTask | null>(null);
  const [steps, setSteps] = useState<TaskStepItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    const [nextTask, nextSteps] = await Promise.all([
      taskApi.getById(taskId, signal),
      taskApi.listSteps(taskId, signal),
    ]);
    setTask(nextTask);
    setSteps(nextSteps.items);
    setError(null);
    return nextTask;
  }, [taskId]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const next = await load(controller.signal);
        if (!TERMINAL.has(next.status)) timer = window.setTimeout(() => void refresh(), 3000);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : 'Task load failed');
        }
      }
    };
    void refresh();
    return () => {
      controller.abort();
      if (timer) window.clearTimeout(timer);
    };
  }, [load]);

  const retry = async () => {
    if (!task) return;
    setRetrying(true);
    try {
      const next = await taskApi.retry(task.id);
      navigate(`/tasks/${next.id}`);
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : 'Retry failed');
    } finally {
      setRetrying(false);
    }
  };

  if (!task) {
    return <div className="ws-task-detail-state">{error ?? (zh ? '加载中…' : 'Loading...')}</div>;
  }

  return (
    <div className="ws-task-detail-page">
      <header className="ws-task-detail-header">
        <button type="button" className="ws-icon-btn" aria-label="Back" onClick={() => navigate(-1)}>
          <ChevronLeft size={20} />
        </button>
        <div className="ws-task-detail-heading">
          <h1>{task.type}</h1>
          <span className={`ws-task-status ws-task-status--${task.status}`}>{task.status}</span>
        </div>
        {(task.status === 'failed' || task.status === 'cancelled') && (
          <button type="button" className="ws-task-retry" onClick={() => void retry()} disabled={retrying}>
            {retrying ? <LoaderCircle size={16} className="ws-queue-spinner" /> : <RotateCcw size={16} />}
            {zh ? '继续任务' : 'Resume'}
          </button>
        )}
      </header>

      <div className="ws-task-summary">
        <div><span>ID</span><strong>{task.id}</strong></div>
        <div><span>{zh ? '积分' : 'Credits'}</span><strong>{task.creditConsumed ?? task.creditReserved}</strong></div>
        <div><span>{zh ? '步骤' : 'Steps'}</span><strong>{task.stepsDone ?? 0}/{task.stepsTotal ?? steps.length}</strong></div>
        <div><span>{zh ? '进度' : 'Progress'}</span><strong>{task.progress}%</strong></div>
      </div>

      <div className="ws-task-progress-track">
        <span style={{ width: `${task.progress}%` }} />
      </div>
      {task.stageLabel && <p className="ws-task-stage-label">{task.stageLabel}</p>}
      {error && <p className="ws-task-detail-error">{error}</p>}

      <section className="ws-task-timeline">
        <h2>{zh ? '执行步骤' : 'Execution steps'}</h2>
        {steps.length === 0 && <p className="ws-task-empty">{zh ? '暂无步骤记录' : 'No step records'}</p>}
        {steps.map((step) => (
          <article key={step.id} className={`ws-task-step ws-task-step--${step.status}`}>
            <div className="ws-task-step-marker"><StepIcon status={step.status} /></div>
            <div className="ws-task-step-body">
              <div className="ws-task-step-title">
                <strong>{step.stepCode}</strong>
                <span>{step.status}</span>
                {step.reused && <span className="ws-task-reused">{zh ? '复用' : 'Reused'}</span>}
              </div>
              {step.summary && <p>{step.summary}</p>}
              {step.errorMessage && <p className="ws-task-step-error">{step.errorMessage}</p>}
              <small>{formatTime(step.startedAt)} → {formatTime(step.finishedAt)}</small>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
