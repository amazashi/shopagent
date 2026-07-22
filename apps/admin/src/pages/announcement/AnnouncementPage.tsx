import { useEffect, useState, type FormEvent } from 'react';
import { announcementApi, type AnnouncementConfig } from '@/api';

const empty: AnnouncementConfig = {
  version: 1,
  titleZh: '',
  titleEn: '',
  bodyZh: '',
  bodyEn: '',
  enabled: true,
};

export function AnnouncementPage() {
  const [form, setForm] = useState<AnnouncementConfig>(empty);
  const [bumpVersion, setBumpVersion] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await announcementApi.get();
      setForm(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setOk(null);
    try {
      const data = await announcementApi.update({
        titleZh: form.titleZh,
        titleEn: form.titleEn,
        bodyZh: form.bodyZh,
        bodyEn: form.bodyEn,
        enabled: form.enabled,
        bumpVersion,
      });
      setForm(data);
      setOk(
        bumpVersion
          ? `已保存，版本更新为 v${data.version}（用户端将自动弹出）`
          : `已保存，版本保持 v${data.version}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="page-loading">加载中…</div>;
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>公告与帮助</h1>
          <p className="muted">编辑前台「公告与帮助」弹窗文案；提升版本号可再次自动弹出。</p>
        </div>
      </header>

      {error && <div className="error-banner">{error}</div>}
      {ok && <div className="ok-banner">{ok}</div>}

      <form className="card stack-form" onSubmit={(e) => void onSubmit(e)}>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <span className="badge active">当前版本 v{form.version}</span>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
            />
            启用弹窗
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <input
              type="checkbox"
              checked={bumpVersion}
              onChange={(e) => setBumpVersion(e.target.checked)}
            />
            保存时提升版本（触发用户端自动弹出）
          </label>
        </div>

        <label>
          标题（中文）
          <input
            value={form.titleZh}
            onChange={(e) => setForm((f) => ({ ...f, titleZh: e.target.value }))}
            required
          />
        </label>
        <label>
          标题（英文）
          <input
            value={form.titleEn}
            onChange={(e) => setForm((f) => ({ ...f, titleEn: e.target.value }))}
            required
          />
        </label>
        <label>
          正文（中文，每行一段）
          <textarea
            rows={8}
            value={form.bodyZh}
            onChange={(e) => setForm((f) => ({ ...f, bodyZh: e.target.value }))}
            required
          />
        </label>
        <label>
          正文（英文，每行一段）
          <textarea
            rows={8}
            value={form.bodyEn}
            onChange={(e) => setForm((f) => ({ ...f, bodyEn: e.target.value }))}
            required
          />
        </label>

        <div className="row-actions">
          <button className="btn primary" type="submit" disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
          <button className="btn ghost" type="button" onClick={() => void load()} disabled={saving}>
            重新加载
          </button>
        </div>
      </form>
    </div>
  );
}
