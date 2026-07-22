import { CloudDownload, LoaderCircle, Play, X, Zap } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../../i18n/context';
import { useTaskQueue } from '@/hooks/useTaskQueue';
import { downloadMedia } from '@/shared/media/actions';
import { useEffect, useMemo, useState } from 'react';

const HIDDEN_HISTORY_KEY = 'shopagent:hidden-history-task-ids';
const readHidden = () => {
  try { return new Set<string>(JSON.parse(localStorage.getItem(HIDDEN_HISTORY_KEY) ?? '[]')); }
  catch { return new Set<string>(); }
};

export function HistoricalQueue() {
  const navigate = useNavigate();
  const { locale } = useI18n();
  const { items, cancelTask } = useTaskQueue(7);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(readHidden);
  const visibleItems = useMemo(() => items.filter((item) => !hiddenIds.has(item.id)), [hiddenIds, items]);
  useEffect(() => {
    const sync = () => setHiddenIds(readHidden());
    window.addEventListener('shopagent:history-hidden', sync);
    return () => window.removeEventListener('shopagent:history-hidden', sync);
  }, []);
  const hide = async (id: string, active: boolean) => {
    if (active) await cancelTask(id);
    const ids = new Set<string>(JSON.parse(localStorage.getItem(HIDDEN_HISTORY_KEY) ?? '[]'));
    ids.add(id);
    localStorage.setItem(HIDDEN_HISTORY_KEY, JSON.stringify([...ids]));
    window.dispatchEvent(new CustomEvent('shopagent:history-hidden'));
  };

  return (
    <aside className="ws-queue">
      <Link to="/historical-queue" className="ws-queue-header">
        <span>{locale === 'zh' ? 'Historical queue' : 'Historical queue'}</span>
        <Zap size={14} fill="currentColor" />
      </Link>

      <div className="ws-queue-list">
        {visibleItems.length === 0 && (
          <p className="ws-queue-empty">{locale === 'zh' ? '暂无任务' : 'No tasks yet'}</p>
        )}

        {visibleItems.map((item) =>
          item.status === 'generating' ? (
            <div
              key={item.id}
              className="ws-queue-item ws-queue-item--generating"
              style={{ background: item.gradient }}
            >
              <LoaderCircle size={28} className="ws-queue-spinner" strokeWidth={2.5} />
              <button
                type="button"
                className="ws-queue-cancel"
                aria-label="Cancel"
                onClick={() => void cancelTask(item.id)}
              >
                <X size={14} />
              </button>
            </div>
          ) : item.status === 'failed' ? (
            <div
              key={item.id}
              className="ws-queue-item ws-queue-item--failed"
              style={{ background: item.gradient }}
              title={locale === 'zh' ? '任务失败' : 'Task failed'}
            >
              <span className="ws-queue-failed-label">!</span>
            </div>
          ) : (
            <div key={item.id} className="ws-queue-item ws-queue-item--done">
              {item.type === 'video' ? <video src={item.thumb} muted preload="metadata" /> : <img src={item.thumb} alt="" />}
              <button
                type="button"
                className="ws-queue-play"
                aria-label="Play"
                onClick={(event) => {
                  const video = event.currentTarget.parentElement?.querySelector('video');
                  if (video) { if (video.paused) void video.play(); else video.pause(); }
                  else navigate(`/tasks/${item.id}`);
                }}
              >
                <span className="ws-queue-play-icon">
                  <Play size={16} fill="currentColor" />
                </span>
              </button>
              <button type="button" className="ws-queue-download" aria-label="Download" onClick={() => item.thumb && downloadMedia(item.thumb, `shopagent-${item.id}`)}>
                <CloudDownload size={14} />
              </button>
              <button type="button" className="ws-queue-cancel" aria-label="Remove" onClick={() => void hide(item.id, false)}>
                <X size={14} />
              </button>
            </div>
          ),
        )}
      </div>
    </aside>
  );
}
