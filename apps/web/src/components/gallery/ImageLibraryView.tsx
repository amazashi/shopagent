import { Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useGalleryLibrary } from '@/hooks/useGalleryLibrary';
import { useFileUpload, type UploadedAsset } from '@/hooks/useFileUpload';
import { usePersistentFeatureState } from '@/hooks/useFeatureParameters';

const LIBRARY_TABS = ['All', 'Role', 'Other'] as const;

export function ImageLibraryView() {
  const [category, setCategory] = useState<'role' | 'other'>('role');
  const [activeTab, setActiveTab] = useState<(typeof LIBRARY_TABS)[number]>('All');
  const inputRef = useRef<HTMLInputElement>(null);
  const { items, loading, removeItem, addItem } = useGalleryLibrary(activeTab);
  const { upload, uploading, error: uploadError } = useFileUpload('reference');
  const [uploadAsset, setUploadAsset] = usePersistentFeatureState<UploadedAsset | null>(
    'gallery',
    'uploadAsset',
    null,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleUploadClick = () => {
    inputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const uploaded = await upload(file);
    if (!uploaded) return;

    setSaveError(null);
    setUploadAsset(uploaded);
  };

  const handleAddToLibrary = async () => {
    if (!uploadAsset) {
      handleUploadClick();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await addItem(uploadAsset.assetId, category);
      setUploadAsset(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to add image to library');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (id: string) => {
    await removeItem(id);
  };

  return (
    <div className="ws-gallery">
      <div className="ws-gallery-scroll">
        <div className="ws-gallery-page">
          <h1 className="ws-gallery-page-title">Image library</h1>

          <section className="ws-gallery-upload-section">
            <h2 className="ws-gallery-section-title">Upload</h2>
            <div className="ws-gallery-upload-row">
              <div className="ws-gallery-upload-field">
                <span className="ws-gallery-field-label">Upload the image</span>
                {uploadAsset ? (
                  <div className="ws-gallery-upload-preview">
                    <img src={uploadAsset.previewUrl} alt="" />
                    <button
                      type="button"
                      aria-label="Clear selected image"
                      onClick={() => setUploadAsset(null)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ws-ev-upload-btn"
                    aria-label="Upload the image"
                    onClick={handleUploadClick}
                    disabled={uploading}
                  >
                    <Plus size={28} strokeWidth={1.5} />
                  </button>
                )}
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => void handleFileChange(event)}
                />
              </div>

              <div className="ws-gallery-category-field">
                <span className="ws-gallery-field-label">categorization</span>
                <div className="ws-ev-radio-row">
                  <label className="ws-ev-radio">
                    <input
                      type="radio"
                      name="gallery-category"
                      value="role"
                      checked={category === 'role'}
                      onChange={() => setCategory('role')}
                    />
                    <span className="ws-ev-radio-mark" />
                    <span>role</span>
                  </label>
                  <label className="ws-ev-radio">
                    <input
                      type="radio"
                      name="gallery-category"
                      value="other"
                      checked={category === 'other'}
                      onChange={() => setCategory('other')}
                    />
                    <span className="ws-ev-radio-mark" />
                    <span>other</span>
                  </label>
                </div>
              </div>

              <button
                type="button"
                className="ws-gallery-upload-btn"
                onClick={() => void handleAddToLibrary()}
                disabled={uploading || saving}
              >
                {uploading ? 'Uploading…' : saving ? 'Saving…' : 'Upload'}
              </button>
            </div>
            {(uploadError || saveError) && (
              <p className="ws-ev-upload-error" role="alert">
                {uploadError || saveError}
              </p>
            )}
          </section>

          <section className="ws-gallery-library-section">
            <div className="ws-dh-voice-library-header">
              <h3 className="ws-dh-section-title">Library</h3>
              <div className="ws-dh-voice-library-tabs" role="tablist" aria-label="Image library filters">
                {LIBRARY_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    className={`ws-dh-voice-library-tab${activeTab === tab ? ' active' : ''}`}
                    onClick={() => setActiveTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="ws-gallery-grid">
              {loading && items.length === 0 ? (
                <p className="ws-gallery-loading">Loading…</p>
              ) : null}
              {items.map((item) => (
                <article key={item.id} className="ws-gallery-card">
                  <img src={item.previewUrl} alt="" />
                  <button
                    type="button"
                    className="ws-gallery-card-remove"
                    aria-label="Remove image"
                    onClick={() => void handleRemove(item.id)}
                  >
                    <X size={12} />
                  </button>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
