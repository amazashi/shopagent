import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { modelsApi, type ModelRow } from '@/api';

export function ModelsPage() {
  const [items, setItems] = useState<ModelRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await modelsApi.list();
    setItems(res.items);
  }

  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
  }, []);

  async function toggle(model: ModelRow) {
    const next = model.status === 'active' ? 'inactive' : 'active';
    await modelsApi.update(model.modelCode, { status: next });
    await load();
  }

  return (
    <div className="page">
      <header className="page-header">
        <h1>模型与定价</h1>
      </header>
      {error && <div className="error-banner">{error}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>代码</th>
              <th>名称</th>
              <th>供应商</th>
              <th>类型</th>
              <th>状态</th>
              <th>能力/定价</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((m) => (
              <tr key={m.modelCode}>
                <td>{m.modelCode}</td>
                <td>{m.displayName}</td>
                <td>{m.provider}</td>
                <td>{m.modelType}</td>
                <td>
                  <span className={`badge ${m.status}`}>{m.status}</span>
                </td>
                <td>
                  {m.capabilityCount} / {m.pricingRuleCount}
                </td>
                <td className="row-actions">
                  <button type="button" className="btn sm" onClick={() => void toggle(m)}>
                    {m.status === 'active' ? '停用' : '启用'}
                  </button>
                  <Link to={`/models/${m.modelCode}`}>定价</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
