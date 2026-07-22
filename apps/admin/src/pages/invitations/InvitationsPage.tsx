import { useEffect, useState, type FormEvent } from 'react';
import { invitationsApi } from '@/api';

export function InvitationsPage() {
  const [items, setItems] = useState<
    Array<{
      id: string;
      code: string;
      codeType: string;
      maxUses: number;
      usedCount: number;
      status: string;
      campaignName: string | null;
      createdAt: string;
    }>
  >([]);
  const [code, setCode] = useState('');
  const [maxUses, setMaxUses] = useState('100');
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await invitationsApi.list({ pageSize: 50 });
    setItems(res.items);
  }

  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
  }, []);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await invitationsApi.create({
        code: code || undefined,
        maxUses: Number(maxUses) || 100,
      });
      setCode('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    }
  }

  async function disable(id: string) {
    await invitationsApi.update(id, { status: 'disabled' });
    await load();
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>邀请码</h1>
      </header>
      <form className="toolbar" onSubmit={(e) => void onCreate(e)}>
        <input
          placeholder="自定义 code（可空自动生成）"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <input
          type="number"
          min={1}
          value={maxUses}
          onChange={(e) => setMaxUses(e.target.value)}
          style={{ width: 120 }}
        />
        <button className="btn primary" type="submit">
          创建
        </button>
      </form>
      {error && <div className="error-banner">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>类型</th>
              <th>使用</th>
              <th>状态</th>
              <th>创建时间</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <code>{item.code}</code>
                </td>
                <td>{item.codeType}</td>
                <td>
                  {item.usedCount}/{item.maxUses}
                </td>
                <td>
                  <span className={`badge ${item.status}`}>{item.status}</span>
                </td>
                <td>{new Date(item.createdAt).toLocaleString()}</td>
                <td>
                  {item.status === 'active' && (
                    <button type="button" className="btn sm" onClick={() => void disable(item.id)}>
                      禁用
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
