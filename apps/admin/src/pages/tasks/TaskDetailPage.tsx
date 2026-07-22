import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { tasksApi, type TaskRow } from '@/api';

export function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const [task, setTask] = useState<(TaskRow & { inputData?: unknown; outputData?: unknown }) | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tasksApi
      .get(taskId)
      .then(setTask)
      .catch((e: Error) => setError(e.message));
  }, [taskId]);

  if (!task) return <div className="page">{error ?? '加载中…'}</div>;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <Link to="/tasks" className="muted">
            ← 任务列表
          </Link>
          <h1>{task.id}</h1>
        </div>
      </header>
      <section className="card">
        <dl className="kv">
          <dt>状态</dt>
          <dd>
            <span className={`badge ${task.status}`}>{task.status}</span>
          </dd>
          <dt>用户</dt>
          <dd>
            {task.userEmail} ({task.userId})
          </dd>
          <dt>功能 / 模型</dt>
          <dd>
            {task.featureCode} / {task.modelCode}
          </dd>
          <dt>结算</dt>
          <dd>{task.settlementStatus}</dd>
          <dt>积分 估/冻/耗</dt>
          <dd>
            {task.estimatedPoints} / {task.frozenPoints} / {task.consumedPoints}
          </dd>
          <dt>错误</dt>
          <dd>
            {task.errorCode ? `${task.errorCode}: ${task.errorMessage}` : '—'}
          </dd>
        </dl>
      </section>
      <section className="card">
        <h2>inputData</h2>
        <pre className="code-block">{JSON.stringify(task.inputData, null, 2)}</pre>
      </section>
      <section className="card">
        <h2>outputData</h2>
        <pre className="code-block">{JSON.stringify(task.outputData, null, 2)}</pre>
      </section>
    </div>
  );
}
