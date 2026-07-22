import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { tasksApi, type TaskRow } from '@/api';

export function TasksPage() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [data, setData] = useState<{ items: TaskRow[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(nextStatus = status) {
    try {
      setError(null);
      const res = await tasksApi.list({
        status: nextStatus || undefined,
        pageSize: 50,
      });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <h1>任务监控</h1>
      </header>
      <div className="toolbar">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setParams(e.target.value ? { status: e.target.value } : {});
          }}
        >
          <option value="">全部状态</option>
          <option value="queued">queued</option>
          <option value="running">running</option>
          <option value="succeeded">succeeded</option>
          <option value="failed">failed</option>
          <option value="cancelled">cancelled</option>
        </select>
        <button type="button" className="btn" onClick={() => void load()}>
          刷新
        </button>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>任务</th>
              <th>用户</th>
              <th>功能</th>
              <th>模型</th>
              <th>状态</th>
              <th>积分</th>
              <th>时间</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.map((t) => (
              <tr key={t.id}>
                <td>{t.id}</td>
                <td>{t.userEmail ?? t.userId}</td>
                <td>{t.featureCode ?? '—'}</td>
                <td>{t.modelCode ?? '—'}</td>
                <td>
                  <span className={`badge ${t.status}`}>{t.status}</span>
                </td>
                <td>
                  {t.consumedPoints || t.frozenPoints || t.estimatedPoints}
                </td>
                <td>{new Date(t.createdAt).toLocaleString()}</td>
                <td>
                  <Link to={`/tasks/${t.id}`}>详情</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">共 {data?.total ?? 0} 条</p>
    </div>
  );
}
