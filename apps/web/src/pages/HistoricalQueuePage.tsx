import { ChevronLeft, CloudDownload, LoaderCircle, Maximize2, Play, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { VideoPreview } from '../components/ecommerce/EcommerceFormFields';
import { useTaskQueue } from '@/hooks/useTaskQueue';
import type { QueueDisplayItem } from '@/features/tasks/task-display';

const HIDDEN_HISTORY_KEY = 'shopagent:hidden-history-task-ids';

function loadHiddenIds() {
  try {
    const value = JSON.parse(localStorage.getItem(HIDDEN_HISTORY_KEY) ?? '[]');
    return new Set<string>(Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

function HistoryGridCard({
  item,
  selected,
  checked,
  onSelect,
  onToggleCheck,
  onDownload,
  onRemove,
}: {
  item: QueueDisplayItem;
  selected: boolean;
  checked: boolean;
  onSelect: () => void;
  onToggleCheck: () => void;
  onDownload: () => void;
  onRemove: () => void;
}) {
  if (item.status === 'generating') {
    return (
      <article
        className={`ws-hq-card ws-hq-card--generating${selected ? ' selected' : ''}`}
        style={{ background: item.gradient }}
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect();
          }
        }}
      >
        <LoaderCircle size={28} className="ws-queue-spinner" strokeWidth={2.5} />
        <span className="ws-hq-type">{item.type}</span>
        <button
          type="button"
          className={`ws-hq-check${checked ? ' checked' : ''}`}
          aria-label="Select item"
          onClick={(event) => { event.stopPropagation(); onToggleCheck(); }}
        >
          <span className="ws-hq-check-mark" />
        </button>
        <button
          type="button"
          className="ws-hq-card-download"
          aria-label="Download"
          onClick={(event) => { event.stopPropagation(); onDownload(); }}
        >
          <CloudDownload size={14} />
        </button>
        <button
          type="button"
          className="ws-hq-card-remove"
          aria-label="Remove"
          onClick={(event) => { event.stopPropagation(); onRemove(); }}
        >
          <X size={14} />
        </button>
      </article>
    );
  }

  if (item.status === 'failed') {
    return (
      <article
        className={`ws-hq-card ws-hq-card--generating${selected ? ' selected' : ''}`}
        style={{ background: item.gradient }}
        role="button"
        tabIndex={0}
        onClick={onSelect}
      >
        <span className="ws-queue-failed-label">!</span>
        <span className="ws-hq-type">{item.type}</span>
      </article>
    );
  }

  return (
    <article
      className={`ws-hq-card ws-hq-card--done${selected ? ' selected' : ''}`}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      {item.type === 'video' ? (
        <video src={item.thumb} muted preload="metadata" />
      ) : (
        <img src={item.thumb} alt="" />
      )}
      {item.type === 'video' && (
        <button type="button" className="ws-hq-card-play" aria-label="Play" onClick={(event) => { event.stopPropagation(); onSelect(); }}>
          <span className="ws-queue-play-icon">
            <Play size={16} fill="currentColor" />
          </span>
        </button>
      )}
      <span className="ws-hq-type">{item.type}</span>
      <button
        type="button"
        className={`ws-hq-check${checked ? ' checked' : ''}`}
        aria-label="Select item"
        aria-pressed={checked}
        onClick={(event) => {
          event.stopPropagation();
          onToggleCheck();
        }}
      >
        <span className="ws-hq-check-mark" />
      </button>
      <button
        type="button"
        className="ws-hq-card-download"
        aria-label="Download"
        onClick={(event) => {
          event.stopPropagation();
          onDownload();
        }}
      >
        <CloudDownload size={14} />
      </button>
      <button
        type="button"
        className="ws-hq-card-remove"
        aria-label="Remove"
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
      >
        <X size={14} />
      </button>
    </article>
  );
}

export function HistoricalQueuePage() {
  const navigate = useNavigate();
  const { items, loading, cancelTask } = useTaskQueue();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(loadHiddenIds);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setHiddenIds(loadHiddenIds());
    window.addEventListener('shopagent:history-hidden', sync);
    return () => window.removeEventListener('shopagent:history-hidden', sync);
  }, []);

  const visibleItems = useMemo(
    () => items.filter((item) => !hiddenIds.has(item.id)),
    [hiddenIds, items],
  );

  const selectedItem = useMemo(
    () => visibleItems.find((item) => item.id === selectedId) ?? visibleItems[0] ?? null,
    [selectedId, visibleItems],
  );

  const allChecked = visibleItems.length > 0 && visibleItems.every((item) => checkedIds.has(item.id));

  const toggleCheck = (id: string) => {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setCheckedIds(allChecked ? new Set() : new Set(visibleItems.map((item) => item.id)));
  };

  const downloadItem = (item: QueueDisplayItem) => {
    if (!item.thumb || item.status !== 'done') {
      setFeedback('This task has no downloadable result yet.');
      return;
    }
    const link = document.createElement('a');
    link.href = item.thumb;
    link.download = `shopagent-${item.id}.${item.type === 'video' ? 'mp4' : 'png'}`;
    link.target = '_blank';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setFeedback('Download started.');
  };

  const removeItems = async (targets: QueueDisplayItem[]) => {
    try {
      for (const item of targets) {
        if (item.status === 'generating') await cancelTask(item.id);
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Unable to cancel the selected task.');
      return;
    }
    const ids = targets.map((item) => item.id);
    setHiddenIds((current) => {
      const next = new Set([...current, ...ids]);
      localStorage.setItem(HIDDEN_HISTORY_KEY, JSON.stringify([...next]));
      window.dispatchEvent(new CustomEvent('shopagent:history-hidden'));
      return next;
    });
    setCheckedIds((current) => new Set([...current].filter((id) => !ids.includes(id))));
    if (selectedId && ids.includes(selectedId)) setSelectedId(null);
    setFeedback(`${ids.length} item${ids.length === 1 ? '' : 's'} removed from the queue.`);
  };

  const actionItems = () => {
    const checked = visibleItems.filter((item) => checkedIds.has(item.id));
    return checked.length > 0 ? checked : selectedItem ? [selectedItem] : [];
  };

  const previewImage =
    selectedItem?.status === 'done' && selectedItem.thumb ? selectedItem.thumb : undefined;

  return (
    <div className="ws-hq-page">
      <div className="ws-hq-layout">
        <div className="ws-hq-preview-col">
          {previewImage && selectedItem?.type === 'video' ? (
            <video className="ws-hq-video-preview" src={previewImage} controls preload="metadata" />
          ) : previewImage ? (
            <VideoPreview image={previewImage} placeholder="preview" showControls={false} />
          ) : selectedItem ? (
            <div
              className="ws-hq-preview-generating"
              style={{ background: selectedItem.gradient }}
            >
              <LoaderCircle size={36} className="ws-queue-spinner" strokeWidth={2.5} />
              <div className="ws-ev-preview-bar">
                <button type="button" className="ws-ev-preview-play" aria-label="Play" onClick={() => setFeedback('The result is still generating.')}>
                  <Play size={14} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className="ws-ev-preview-expand"
                  aria-label="Fullscreen"
                  onClick={(event) => void (event.currentTarget.closest('.ws-hq-preview-generating') as HTMLElement | null)?.requestFullscreen()}
                >
                  <Maximize2 size={14} />
                </button>
              </div>
            </div>
          ) : (
            <VideoPreview placeholder="preview" />
          )}
        </div>

        <div className="ws-hq-grid-col">
          <div className="ws-hq-topbar">
            <h1 className="ws-hq-title">Historical queue</h1>
            <button
              type="button"
              className="ws-hq-back"
              aria-label="Go back"
              onClick={() => navigate(-1)}
            >
              <ChevronLeft size={22} strokeWidth={2} />
            </button>
          </div>

          <div className="ws-hq-grid">
            {loading && <p className="ws-queue-empty">Loading...</p>}
            {!loading && visibleItems.length === 0 && <p className="ws-queue-empty">No tasks yet</p>}
            {visibleItems.map((item) => (
              <HistoryGridCard
                key={item.id}
                item={item}
                selected={selectedId === item.id}
                checked={checkedIds.has(item.id)}
                onSelect={() => setSelectedId(item.id)}
                onToggleCheck={() => toggleCheck(item.id)}
                onDownload={() => downloadItem(item)}
                onRemove={() => void removeItems([item])}
              />
            ))}
          </div>
        </div>
      </div>

      {feedback && <div className="ws-hq-feedback" role="status">{feedback}</div>}

      <div className="ws-hq-footer">
        <button
          type="button"
          className="ws-hq-btn ws-hq-btn--outline"
          disabled={!selectedItem}
          onClick={() => selectedItem && navigate(`/tasks/${selectedItem.id}`)}
        >
          Details
        </button>
        <button
          type="button"
          className="ws-hq-btn ws-hq-btn--primary"
          disabled={actionItems().length === 0}
          onClick={() => void removeItems(actionItems())}
        >
          Delete
        </button>
        <button
          type="button"
          className="ws-hq-btn ws-hq-btn--primary"
          disabled={!actionItems().some((item) => item.status === 'done' && item.thumb)}
          onClick={() => actionItems().filter((item) => item.status === 'done').forEach(downloadItem)}
        >
          Download
        </button>
        <button type="button" className="ws-hq-btn ws-hq-btn--outline" onClick={toggleSelectAll}>
          {allChecked ? 'Deselect All' : 'Select All'}
        </button>
      </div>
    </div>
  );
}
