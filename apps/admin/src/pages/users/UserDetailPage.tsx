import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { pointsApi, usersApi, type UserRow } from '@/api';
import { AdminApiError } from '@/shared/http/client';

export function UserDetailPage() {
  const { userId = '' } = useParams();
  const [user, setUser] = useState<UserRow | null>(null);
  const [points, setPoints] = useState('1000');
  const [remark, setRemark] = useState('运营发放测试积分');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await usersApi.get(userId);
    setUser(res);
  }

  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
  }, [userId]);

  async function adjust(kind: 'grant' | 'deduct', e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const body = {
        userId,
        points: Number(points),
        remark,
      };
      const res = kind === 'grant' ? await pointsApi.grant(body) : await pointsApi.deduct(body);
      setMessage(
        `${kind === 'grant' ? '发放' : '扣减'}成功：Δ ${res.appliedDelta}，余额 ${res.available}`,
      );
      await load();
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : '操作失败');
    }
  }

  async function toggleStatus() {
    if (!user) return;
    const next = user.status === 'active' ? 'disabled' : 'active';
    await usersApi.update(user.id, { status: next });
    await load();
  }

  async function toggleShare() {
    if (!user) return;
    await usersApi.update(user.id, { shareProgramEnabled: !user.shareProgramEnabled });
    await load();
  }

  if (!user) return <div className="page">{error ?? '加载中…'}</div>;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <Link to="/users" className="muted">
            ← 用户列表
          </Link>
          <h1>{user.email}</h1>
        </div>
      </header>
      {message && <div className="ok-banner">{message}</div>}
      {error && <div className="error-banner">{error}</div>}

      <div className="card-grid">
        <section className="card">
          <h2>基本信息</h2>
          <dl className="kv">
            <dt>ID</dt>
            <dd>{user.id}</dd>
            <dt>publicId</dt>
            <dd>{user.publicId}</dd>
            <dt>状态</dt>
            <dd>
              <span className={`badge ${user.status}`}>{user.status}</span>
              <button type="button" className="btn sm" onClick={() => void toggleStatus()}>
                切换启停
              </button>
            </dd>
            <dt>分销</dt>
            <dd>
              {user.shareProgramEnabled ? '开启' : '关闭'}
              <button type="button" className="btn sm" onClick={() => void toggleShare()}>
                切换
              </button>
            </dd>
            <dt>可用 / 冻结</dt>
            <dd>
              {user.availablePoints} / {user.frozenPoints}
            </dd>
          </dl>
        </section>

        <section className="card">
          <h2>积分调整</h2>
          <form className="stack-form" onSubmit={(e) => void adjust('grant', e)}>
            <label>
              积分数量
              <input
                type="number"
                min={1}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                required
              />
            </label>
            <label>
              备注
              <input value={remark} onChange={(e) => setRemark(e.target.value)} required />
            </label>
            <div className="row-actions">
              <button className="btn primary" type="submit">
                发放
              </button>
              <button className="btn danger" type="button" onClick={(e) => void adjust('deduct', e)}>
                扣减
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="card">
        <h2>最近流水</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>类型</th>
                <th>变动</th>
                <th>余额</th>
                <th>备注</th>
              </tr>
            </thead>
            <tbody>
              {user.recentTransactions?.map((tx) => (
                <tr key={tx.id}>
                  <td>{new Date(tx.createdAt).toLocaleString()}</td>
                  <td>{tx.type}</td>
                  <td>{tx.changeAvailable}</td>
                  <td>{tx.balanceAvailable}</td>
                  <td>{tx.remark ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
