import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { opsApi } from '@/api';

export function DashboardPage() {
  const [stats, setStats] = useState<{
    usersTotal: number;
    tasksToday: number;
    tasksFailed24h: number;
    pointsGrantOpsToday: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    opsApi
      .summary()
      .then(setStats)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <h1>仪表盘</h1>
      </header>
      {error && <div className="error-banner">{error}</div>}
      <div className="stat-grid">
        <StatCard label="用户总数" value={stats?.usersTotal} to="/users" />
        <StatCard label="今日任务" value={stats?.tasksToday} to="/tasks" />
        <StatCard label="24h 失败任务" value={stats?.tasksFailed24h} to="/tasks?status=failed" />
        <StatCard label="今日发放操作" value={stats?.pointsGrantOpsToday} to="/points/grant" />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  to,
}: {
  label: string;
  value?: number;
  to: string;
}) {
  return (
    <Link to={to} className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value ?? '—'}</div>
    </Link>
  );
}
