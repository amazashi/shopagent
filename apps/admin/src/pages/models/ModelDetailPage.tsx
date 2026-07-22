import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { modelsApi } from '@/api';

export function ModelDetailPage() {
  const { modelCode = '' } = useParams();
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof modelsApi.get>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [featureDrafts, setFeatureDrafts] = useState<Record<string, string>>({});
  const [savingFeature, setSavingFeature] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const res = await modelsApi.get(modelCode);
    setDetail(res);
    const next: Record<string, string> = {};
    for (const rule of res.pricingRules) next[rule.id] = String(rule.basePoints);
    setDrafts(next);
    setFeatureDrafts(
      Object.fromEntries(
        res.featurePricing.map((item) => [item.featureCode, String(item.points)]),
      ),
    );
  }

  async function saveFeature(featureCode: string) {
    const points = Number(featureDrafts[featureCode]);
    if (!Number.isInteger(points) || points < 0) {
      setError('积分必须是大于或等于 0 的整数');
      return;
    }
    setSavingFeature(featureCode);
    setError(null);
    setMessage(null);
    try {
      await modelsApi.updateFeaturePricing(modelCode, featureCode, points);
      await load();
      setMessage('功能模型积分已更新，前台下次报价立即生效。');
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败');
    } finally {
      setSavingFeature(null);
    }
  }

  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
  }, [modelCode]);

  async function save(ruleId: string) {
    const basePoints = Number(drafts[ruleId]);
    await modelsApi.updatePricing(ruleId, { basePoints });
    await load();
  }

  if (!detail) return <div className="page">{error ?? '加载中…'}</div>;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <Link to="/models" className="muted">
            ← 模型列表
          </Link>
          <h1>
            {detail.displayName}{' '}
            <span className="muted">({detail.modelCode})</span>
          </h1>
        </div>
      </header>
      {error && <div className="error-banner">{error}</div>}
      {message && <div className="ok-banner">{message}</div>}
      <section className="card">
        <h2>功能模型积分</h2>
        <p className="muted">这里设置的是前台该功能选择此模型时，每次输出的实际积分。</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>功能</th>
                <th>功能代码</th>
                <th>阶段</th>
                <th>积分/次</th>
                <th>来源</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {detail.featurePricing.map((item) => (
                <tr key={`${item.featureCode}:${item.stageCode}`}>
                  <td>{item.featureNameZh}</td>
                  <td><code>{item.featureCode}</code></td>
                  <td>{item.stageCode}</td>
                  <td>
                    <input
                      className="input-sm"
                      type="number"
                      min={0}
                      step={1}
                      value={featureDrafts[item.featureCode] ?? ''}
                      onChange={(e) =>
                        setFeatureDrafts((previous) => ({
                          ...previous,
                          [item.featureCode]: e.target.value,
                        }))
                      }
                    />
                  </td>
                  <td>{item.overridden ? '后台设置' : '继承旧定价'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={savingFeature === item.featureCode}
                      onClick={() => void saveFeature(item.featureCode)}
                    >
                      {savingFeature === item.featureCode ? '保存中…' : '保存'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card">
        <h2>底层定价规则</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>能力</th>
                <th>状态</th>
                <th>优先级</th>
                <th>积分</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {detail.pricingRules.map((rule) => (
                <tr key={rule.id}>
                  <td>{rule.id}</td>
                  <td>{rule.capability ?? '—'}</td>
                  <td>{rule.status}</td>
                  <td>{rule.priority}</td>
                  <td>
                    <input
                      className="input-sm"
                      type="number"
                      min={0}
                      value={drafts[rule.id] ?? ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [rule.id]: e.target.value }))
                      }
                    />
                  </td>
                  <td>
                    <button type="button" className="btn sm" onClick={() => void save(rule.id)}>
                      保存
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
