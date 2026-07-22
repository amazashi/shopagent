import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usersApi, type UserRow } from '@/api';

export function UsersPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [data, setData] = useState<{ items: UserRow[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setError(null);
      const res = await usersApi.list({
        q: q || undefined,
        status: status || undefined,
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
        <h1>用户管理</h1>
      </header>
      <div className="toolbar">
        <input
          placeholder="邮箱 / publicId / id"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">全部状态</option>
          <option value="active">active</option>
          <option value="disabled">disabled</option>
          <option value="banned">banned</option>
        </select>
        <button type="button" className="btn" onClick={() => void load()}>
          查询
        </button>
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>邮箱</th>
              <th>昵称</th>
              <th>状态</th>
              <th>可用积分</th>
              <th>冻结</th>
              <th>分销</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>{u.email}</td>
                <td>{u.nickname ?? '—'}</td>
                <td>
                  <span className={`badge ${u.status}`}>{u.status}</span>
                </td>
                <td>{u.availablePoints}</td>
                <td>{u.frozenPoints}</td>
                <td>{u.shareProgramEnabled ? '开' : '关'}</td>
                <td>
                  <Link to={`/users/${u.id}`}>详情</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">共 {data?.total ?? 0} 人</p>
    </div>
  );
}
