import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { affiliateApi, type AffiliateSummary } from '@/api/affiliate';
import { creditsApi, type PointTransaction } from '@/api/credits';
import { useAuth } from '@/features/auth/AuthProvider';
import { useI18n } from '@/i18n/context';

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=160&h=160&fit=crop&crop=face';

function formatConsumeTime(iso: string) {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${h}:${min}`;
}

function formatPoints(amount: number) {
  if (amount > 0) return `+${amount}`;
  return String(amount);
}

export function MyPage() {
  const { locale } = useI18n();
  const { user, refreshProfile } = useAuth();
  const zh = locale === 'zh';

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [transactions, setTransactions] = useState<PointTransaction[]>([]);
  const [affiliate, setAffiliate] = useState<AffiliateSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [shareBusy, setShareBusy] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
  }, [user?.displayName]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [txRes, affRes] = await Promise.all([
        creditsApi.listTransactions({ page: 1, pageSize: 100 }),
        affiliateApi.getSummary(),
      ]);
      setTransactions(txRes.items);
      setAffiliate(affRes);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shareEnabled = affiliate?.enabled ?? user?.shareProgramEnabled ?? false;

  const handleEditName = () => {
    const next = window.prompt(zh ? '修改昵称' : 'Edit display name', displayName);
    if (next?.trim()) {
      setDisplayName(next.trim());
      setMessage(zh ? '昵称已更新（Mock 仅本地）' : 'Display name updated (mock local only)');
    }
  };

  const handleShareCode = async () => {
    setShareBusy(true);
    setMessage('');
    try {
      const res = await affiliateApi.getShareCode();
      setAffiliate((prev) => (prev ? { ...prev, shareCode: res.shareCode } : prev));
      setMessage(
        zh ? `分享码：${res.shareCode}` : `Share code: ${res.shareCode}`,
      );
      try {
        await navigator.clipboard.writeText(res.shareCode);
      } catch {
        // ignore clipboard errors
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : zh ? '获取失败' : 'Failed');
    } finally {
      setShareBusy(false);
    }
  };

  const handleWithdraw = async () => {
    setWithdrawBusy(true);
    setMessage('');
    try {
      await affiliateApi.requestWithdraw();
      setAffiliate((prev) => (prev ? { ...prev, commissionHkd: 0 } : prev));
      setMessage(zh ? '提现申请已提交' : 'Withdrawal requested');
      await refreshProfile();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : zh ? '提现失败' : 'Withdraw failed');
    } finally {
      setWithdrawBusy(false);
    }
  };

  const rows = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.category ||
          tx.type === 'consume' ||
          tx.type === 'topup' ||
          tx.type === 'grant',
      ),
    [transactions],
  );

  return (
    <div className="ws-my-page">
      <header className="ws-my-header">
        <div className="ws-my-profile">
          <img
            className="ws-my-avatar"
            src={user?.avatarUrl ?? DEFAULT_AVATAR}
            alt=""
            width={72}
            height={72}
          />
          <div className="ws-my-profile-text">
            <div className="ws-my-name-row">
              <span className="ws-my-name">{displayName || user?.email?.split('@')[0] || 'User'}</span>
              <button
                type="button"
                className="ws-my-edit-btn"
                aria-label={zh ? '编辑昵称' : 'Edit name'}
                onClick={handleEditName}
              >
                <Pencil size={14} strokeWidth={1.75} />
              </button>
            </div>
            <div className="ws-my-id">{user?.publicId ?? user?.id}</div>
            <div className="ws-my-email">
              Email : {user?.email ?? '—'}
            </div>
          </div>
        </div>

        {shareEnabled && (
          <div className="ws-my-actions">
            <button
              type="button"
              className="ws-my-share-btn"
              disabled={shareBusy}
              onClick={() => void handleShareCode()}
            >
              {zh ? '获取分享码' : 'Get Share Code'}
            </button>
            <div className="ws-my-commission-row">
              <span className="ws-my-commission-label">
                {zh ? '佣金' : 'Commission'} :
              </span>
              <span className="ws-my-commission-value">
                {affiliate?.commissionHkd?.toLocaleString() ?? '0'}
              </span>
              <span className="ws-my-commission-currency">HKD</span>
              <button
                type="button"
                className="ws-my-withdraw-btn"
                disabled={withdrawBusy || (affiliate?.commissionHkd ?? 0) <= 0}
                onClick={() => void handleWithdraw()}
              >
                {zh ? '提现' : 'Withdraw'}
              </button>
            </div>
          </div>
        )}
      </header>

      {message && <p className="ws-my-message">{message}</p>}

      <section className="ws-my-consume">
        <h2 className="ws-my-consume-title">Consume</h2>
        <div className="ws-my-table-wrap">
          <table className="ws-my-table">
            <thead>
              <tr>
                <th>time</th>
                <th>type</th>
                <th>function</th>
                <th>points</th>
                <th>state</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="ws-my-table-empty">
                    {zh ? '加载中…' : 'Loading…'}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="ws-my-table-empty">
                    {zh ? '暂无记录' : 'No records'}
                  </td>
                </tr>
              ) : (
                rows.map((tx) => {
                  const state = tx.status ?? (tx.amount === 0 && tx.type === 'consume' ? 'fail' : 'success');
                  return (
                    <tr key={tx.id}>
                      <td>{formatConsumeTime(tx.createdAt)}</td>
                      <td>{tx.category ?? tx.type}</td>
                      <td>{tx.function ?? ''}</td>
                      <td>{formatPoints(tx.amount)}</td>
                      <td>
                        <span
                          className={
                            state === 'success' ? 'ws-my-state-success' : 'ws-my-state-fail'
                          }
                        >
                          {state}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
