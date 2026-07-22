import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, RefreshCw, Trash2, Upload, Video } from 'lucide-react';
import { exploreApi, type ExploreWorkRow } from '@/api';

const PAGE_SIZE = 24;

export function ExplorePage() {
  const [items, setItems] = useState<ExploreWorkRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [selectedFilter, setSelectedFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await exploreApi.list({
        page,
        pageSize: PAGE_SIZE,
        selected: selectedFilter === '' ? undefined : selectedFilter === 'selected',
      });
      setItems(result.items);
      setTotal(result.total);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '加载展示样片失败');
    } finally {
      setLoading(false);
    }
  }, [page, selectedFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(item: ExploreWorkRow) {
    setSavingId(item.id);
    setError(null);
    try {
      const updated = await exploreApi.update(item.id, !item.selected);
      if (selectedFilter !== '') {
        setItems((current) => current.filter((entry) => entry.id !== item.id));
        setTotal((current) => Math.max(0, current - 1));
      } else {
        setItems((current) =>
          current.map((entry) => (entry.id === updated.id ? updated : entry)),
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '更新展示状态失败');
    } finally {
      setSavingId(null);
    }
  }

  async function uploadFile(file: File) {
    setUploading(true);
    setError(null);
    let uploadId: string | null = null;
    try {
      const intent = await exploreApi.createUpload({
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        title: uploadTitle.trim() || undefined,
      });
      uploadId = intent.id;
      if (intent.uploadUrl.startsWith('mock://')) {
        throw new Error('当前存储配置不支持后台真实上传，请启用 OSS');
      }
      const response = await fetch(intent.uploadUrl, {
        method: 'PUT',
        headers: intent.headers,
        body: file,
      });
      if (!response.ok) throw new Error(`上传 OSS 失败（${response.status}）`);
      await exploreApi.completeUpload(intent.id);
      setUploadTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setPage(1);
      await load();
    } catch (reason) {
      if (uploadId) {
        await exploreApi.deleteUpload(uploadId).catch(() => undefined);
      }
      setError(reason instanceof Error ? reason.message : '上传样片失败');
    } finally {
      setUploading(false);
    }
  }

  async function deleteUpload(item: ExploreWorkRow) {
    if (!window.confirm(`确定删除上传样片“${item.title}”吗？`)) return;
    setSavingId(item.id);
    setError(null);
    try {
      await exploreApi.deleteUpload(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setTotal((current) => Math.max(0, current - 1));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '删除上传样片失败');
    } finally {
      setSavingId(null);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="page explore-admin-page">
      <header className="page-header">
        <div>
          <h1>Explore 展示样片</h1>
          <p className="muted">可以直接上传图片/视频，也可以从已生成作品中选择展示。</p>
        </div>
        <button type="button" className="btn icon-btn" onClick={() => void load()} disabled={loading} title="刷新">
          <RefreshCw size={16} className={loading ? 'spin' : undefined} />
        </button>
      </header>

      <section className="card explore-upload-panel">
        <div>
          <h2>直接上传样片</h2>
          <p className="muted">支持 PNG、JPG、WebP、MP4、MOV、WebM；视频最大 1GB，上传完成后自动展示。</p>
        </div>
        <input
          value={uploadTitle}
          maxLength={255}
          placeholder="样片标题（可选）"
          onChange={(event) => setUploadTitle(event.target.value)}
        />
        <button type="button" className="btn primary" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
          <Upload size={16} /> {uploading ? '上传中…' : '选择图片或视频'}
        </button>
        <input
          ref={fileInputRef}
          className="explore-upload-input"
          type="file"
          accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
          disabled={uploading}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadFile(file);
          }}
        />
      </section>

      <h2 className="explore-library-title">生成作品与上传样片</h2>

      <div className="toolbar">
        <select
          aria-label="展示状态"
          value={selectedFilter}
          onChange={(event) => {
            setPage(1);
            setSelectedFilter(event.target.value);
          }}
        >
          <option value="">全部作品</option>
          <option value="selected">已展示</option>
          <option value="unselected">未展示</option>
        </select>
        <span className="muted">共 {total} 个作品</span>
      </div>

      {error && <div className="error-banner">{error}</div>}
      {!loading && items.length === 0 ? <div className="card empty-cell">没有可展示的已完成作品</div> : null}

      <div className="explore-admin-grid">
        {items.map((item) => (
          <article key={item.id} className={`explore-admin-card${item.selected ? ' selected' : ''}`}>
            <div className="explore-admin-media">
              {item.mediaType === 'video' ? (
                <video src={item.previewUrl} poster={item.coverUrl} controls playsInline preload="metadata" />
              ) : (
                <img src={item.previewUrl} alt={item.title} loading="lazy" />
              )}
            </div>
            <div className="explore-admin-card-body">
              <div className="explore-admin-meta">
                {item.mediaType === 'video' ? <Video size={15} /> : <Image size={15} />}
                <span title={item.title}>{item.title}</span>
                <span className={`explore-source-badge ${item.sourceType}`}>{item.sourceType === 'upload' ? '直接上传' : '生成作品'}</span>
              </div>
              <time>{new Date(item.createdAt).toLocaleString()}</time>
              <label className="explore-admin-toggle">
                <input
                  type="checkbox"
                  checked={item.selected}
                  disabled={savingId === item.id}
                  onChange={() => void toggle(item)}
                />
                <span>{savingId === item.id ? '保存中' : item.selected ? '前台展示' : '不展示'}</span>
              </label>
              {item.canDelete ? (
                <button type="button" className="btn danger explore-delete-btn" disabled={savingId === item.id} onClick={() => void deleteUpload(item)}>
                  <Trash2 size={14} /> 删除上传样片
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      {total > PAGE_SIZE ? (
        <div className="explore-admin-pagination">
          <button type="button" className="btn" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>上一页</button>
          <span className="muted">第 {page} / {pageCount} 页</span>
          <button type="button" className="btn" disabled={page >= pageCount || loading} onClick={() => setPage((value) => value + 1)}>下一页</button>
        </div>
      ) : null}
    </div>
  );
}
