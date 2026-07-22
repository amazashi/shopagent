import { useState, type FormEvent } from 'react';
import { pointsApi } from '@/api';
import { AdminApiError } from '@/shared/http/client';

export function GrantPage() {
  const [email, setEmail] = useState('demo@shopagent.test');
  const [points, setPoints] = useState('1000');
  const [remark, setRemark] = useState('运营测试包');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setResult(null);
    setError(null);
    try {
      const res = await pointsApi.grant({
        email: email.trim(),
        points: Number(points),
        remark,
      });
      setResult(
        `已发放给用户 ${res.userId}：Δ ${res.appliedDelta}，可用 ${res.available}${res.replayed ? '（幂等重放）' : ''}`,
      );
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : '发放失败');
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>快捷发放积分</h1>
      </header>
      <form className="card stack-form narrow" onSubmit={(e) => void onSubmit(e)}>
        <label>
          用户邮箱
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </label>
        <label>
          积分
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
        {result && <div className="ok-banner">{result}</div>}
        {error && <div className="error-banner">{error}</div>}
        <button className="btn primary" type="submit">
          发放
        </button>
      </form>
    </div>
  );
}
