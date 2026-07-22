import { useEffect, useState } from 'react';
import { opsApi } from '@/api';

export function PointTransactionsPage() {
  const [userId, setUserId] = useState('');
  const [data, setData] = useState<{
    items: Array<{
      id: string;
      userId: string;
      type: string;
      changeAvailable: number;
      balanceAvailable: number;
      remark: string | null;
      createdAt: string;
    }>;
    total: number;
  } | null>(null);

  async function load() {
    const res = await opsApi.pointTransactions({
      userId: userId || undefined,
      pageSize: 50,
    });
    setData(res);
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="page">
      <header className="page-header">
        <h1>积分流水</h1>
      </header>
      <div className="toolbar">
        <input
          placeholder="按 userId 筛选"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
        />
        <button type="button" className="btn" onClick={() => void load()}>
          查询
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>时间</th>
              <th>用户</th>
              <th>类型</th>
              <th>变动</th>
              <th>余额</th>
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={row.id}>
                <td>{new Date(row.createdAt).toLocaleString()}</td>
                <td>{row.userId}</td>
                <td>{row.type}</td>
                <td>{row.changeAvailable}</td>
                <td>{row.balanceAvailable}</td>
                <td>{row.remark ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">共 {data?.total ?? 0} 条</p>
    </div>
  );
}
