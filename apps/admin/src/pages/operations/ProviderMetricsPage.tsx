import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import { opsApi, type ProviderMetricsResult } from '@/api';

function percentage(value: number | null) {
  return value == null ? '—' : `${(value * 100).toFixed(1)}%`;
}

function milliseconds(value: number | null) {
  return value == null ? '—' : `${value.toLocaleString()} ms`;
}

export function ProviderMetricsPage() {
  const [hours, setHours] = useState(24);
  const [provider, setProvider] = useState('');
  const [operation, setOperation] = useState('');
  const [data, setData] = useState<ProviderMetricsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setData(
        await opsApi.providerMetrics({
          hours,
          provider: provider || undefined,
          operation: operation || undefined,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载 Provider 指标失败');
    } finally {
      setLoading(false);
    }
  }, [hours, operation, provider]);

  useEffect(() => {
    void load();
  }, [load]);

  const alertStatus = data?.alerts.status ?? 'healthy';
  const StatusIcon =
    alertStatus === 'healthy' ? ShieldCheck : alertStatus === 'critical' ? AlertTriangle : Activity;

  return (
    <div className="page provider-metrics-page">
      <header className="page-header">
        <div>
          <h1>Provider 监控</h1>
          {data && (
            <div className="muted">
              {new Date(data.window.from).toLocaleString()} 至 {new Date(data.window.to).toLocaleString()}
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn icon-btn"
          onClick={() => void load()}
          disabled={loading}
          title="刷新 Provider 指标"
          aria-label="刷新 Provider 指标"
        >
          <RefreshCw size={16} className={loading ? 'spin' : undefined} />
        </button>
      </header>

      <div className="toolbar">
        <select value={hours} onChange={(event) => setHours(Number(event.target.value))}>
          <option value={1}>最近 1 小时</option>
          <option value={6}>最近 6 小时</option>
          <option value={24}>最近 24 小时</option>
          <option value={72}>最近 3 天</option>
          <option value={168}>最近 7 天</option>
        </select>
        <input
          value={provider}
          onChange={(event) => setProvider(event.target.value)}
          placeholder="Provider 精确名称"
        />
        <input
          value={operation}
          onChange={(event) => setOperation(event.target.value)}
          placeholder="Operation 精确名称"
        />
      </div>

      {error && <div className="error-banner">{error}</div>}

      <section className={`health-band ${alertStatus}`}>
        <StatusIcon size={22} />
        <div>
          <strong>{alertStatus === 'healthy' ? '运行正常' : alertStatus === 'warning' ? '需要关注' : '严重告警'}</strong>
          <span>{data?.alerts.activeCount ?? 0} 条活动告警</span>
        </div>
      </section>

      <div className="stat-grid metrics-stat-grid">
        <MetricCard label="调用总数" value={data?.totals.calls.toLocaleString() ?? '—'} />
        <MetricCard label="终态成功率" value={percentage(data?.totals.successRate ?? null)} />
        <MetricCard label="P95 延迟" value={milliseconds(data?.totals.p95LatencyMs ?? null)} />
        <MetricCard label="瞬时错误率" value={percentage(data?.alerts.signals.transientRate ?? null)} />
        <MetricCard label="全局配额降级" value={data?.alerts.signals.distributedDegradedCalls.toString() ?? '—'} />
      </div>

      {data && data.alerts.alerts.length > 0 && (
        <section className="alert-list" aria-label="活动告警">
          {data.alerts.alerts.map((alert) => (
            <div className={`alert-row ${alert.severity}`} key={alert.code}>
              <AlertTriangle size={17} />
              <div>
                <strong>{alert.code}</strong>
                <span>{alert.message}</span>
              </div>
              <code>{alert.value} / {alert.threshold}</code>
            </div>
          ))}
        </section>
      )}

      <section className="metrics-section">
        <h2>Provider / Operation</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Provider</th>
                <th>Operation</th>
                <th>调用</th>
                <th>成功率</th>
                <th>平均延迟</th>
                <th>最大延迟</th>
                <th>失败</th>
              </tr>
            </thead>
            <tbody>
              {data?.byProviderOperation.map((item) => (
                <tr key={`${item.provider}:${item.operation}`}>
                  <td><code>{item.provider}</code></td>
                  <td>{item.operation}</td>
                  <td>{item.calls}</td>
                  <td>{percentage(item.successRate)}</td>
                  <td>{milliseconds(item.avgLatencyMs)}</td>
                  <td>{milliseconds(item.maxLatencyMs)}</td>
                  <td>{item.failed}</td>
                </tr>
              ))}
              {!loading && data?.byProviderOperation.length === 0 && (
                <tr><td colSpan={7} className="empty-cell">当前窗口没有调用数据</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="metrics-section">
        <h2>最近失败</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>Provider</th>
                <th>Operation</th>
                <th>错误</th>
                <th>Request ID</th>
                <th>耗时</th>
              </tr>
            </thead>
            <tbody>
              {data?.recentFailures.map((item) => (
                <tr key={item.id}>
                  <td>{new Date(item.createdAt).toLocaleString()}</td>
                  <td><code>{item.provider}</code></td>
                  <td>{item.operation} #{item.attemptNo}</td>
                  <td title={item.errorMessage ?? undefined}>{item.errorCode ?? item.status}</td>
                  <td><code>{item.requestId ?? '—'}</code></td>
                  <td>{milliseconds(item.latencyMs)}</td>
                </tr>
              ))}
              {!loading && data?.recentFailures.length === 0 && (
                <tr><td colSpan={6} className="empty-cell">当前窗口没有失败记录</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value metric-value">{value}</div>
    </div>
  );
}
