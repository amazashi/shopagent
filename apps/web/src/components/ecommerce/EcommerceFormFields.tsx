import { CircleAlert, Clock3, Download, LoaderCircle, Maximize2, Play, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { UploadUrlRequest } from '@/api/assets';
import { useFileUpload, type UploadedAsset } from '@/hooks/useFileUpload';
import { useFeatureParameter } from '@/hooks/useFeatureParameters';
import { FeatureParameterProvider } from '@/features/generation/FeatureParameterProvider';
import { EcommerceVideoTabs } from './EcommerceVideoTabs';
import { downloadMedia, isVideoUrl } from '@/shared/media/actions';
import type { GenerationTask } from '@/types/domain';

interface VideoPreviewProps {
  image?: string;
  placeholder?: string;
  showControls?: boolean;
  footer?: ReactNode;
  overlay?: ReactNode;
  task?: GenerationTask | null;
  loading?: boolean;
  mediaType?: 'auto' | 'image' | 'video';
}

export function VideoPreview({
  image,
  placeholder = 'preview',
  showControls = true,
  footer,
  overlay,
  task,
  loading = false,
  mediaType = 'auto',
}: VideoPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const runningStatuses = ['created', 'queued', 'running'];
  const taskRunning = task ? runningStatuses.includes(task.status) : false;
  const generating = loading || taskRunning;
  const failed = task?.status === 'failed' || task?.status === 'cancelled';
  const taskOutput = task?.status === 'succeeded' ? task.output?.previewUrl : undefined;
  const mediaUrl =
    task?.status === 'succeeded' ? taskOutput ?? image : !generating && !failed ? image : undefined;
  const ready = Boolean(mediaUrl);
  const video = mediaType === 'video' || (mediaType === 'auto' && isVideoUrl(mediaUrl));
  const progress = Math.max(0, Math.min(100, task?.progress ?? 0));
  const statusLabel = task?.stageLabel || task?.stage;

  const togglePlayback = () => {
    const element = videoRef.current;
    if (!element) return;
    if (element.paused) void element.play();
    else element.pause();
  };

  return (
    <div className="ws-ev-preview-wrap">
      <div
        ref={containerRef}
        className={`ws-ev-preview${ready ? '' : ' ws-ev-preview--empty'}${
          generating ? ' ws-ev-preview--generating' : ''
        }${failed ? ' ws-ev-preview--failed' : ''}`}
      >
        {ready && mediaUrl ? (
          video ? (
            <video ref={videoRef} src={mediaUrl} className="ws-ev-preview-img" preload="metadata" />
          ) : (
            <img src={mediaUrl} alt="" className="ws-ev-preview-img" />
          )
        ) : (
          <div className="ws-ev-preview-placeholder" aria-live="polite">
            {generating ? (
              <LoaderCircle size={34} className="ws-queue-spinner" strokeWidth={2} />
            ) : failed ? (
              <CircleAlert size={34} strokeWidth={1.8} />
            ) : (
              <Clock3 size={34} strokeWidth={1.8} />
            )}
            <span>
              {generating
                ? statusLabel || (task?.status === 'queued' ? 'Waiting in queue' : 'Generating')
                : failed
                  ? task?.error?.message || (task?.status === 'cancelled' ? 'Task cancelled' : 'Generation failed')
                  : placeholder === 'preview'
                    ? 'Waiting for generation'
                    : placeholder}
            </span>
            {generating && (
              <div className="ws-ev-preview-progress">
                <div className="ws-ev-preview-progress-track">
                  <span style={{ width: `${progress}%` }} />
                </div>
                <strong>{progress}%</strong>
              </div>
            )}
          </div>
        )}

        {showControls && ready && mediaUrl && (
          <>
            <button
              type="button"
              className="ws-ev-preview-download"
              aria-label="Download"
              onClick={() => downloadMedia(mediaUrl)}
            >
              <Download size={16} />
            </button>
            <div className="ws-ev-preview-bar">
              <button type="button" className="ws-ev-preview-play" aria-label="Play" disabled={!video} onClick={togglePlayback}>
                <Play size={14} fill="currentColor" />
              </button>
              <button
                type="button"
                className="ws-ev-preview-expand"
                aria-label="Fullscreen"
                onClick={() => void containerRef.current?.requestFullscreen()}
              >
                <Maximize2 size={14} />
              </button>
            </div>
          </>
        )}
        {ready && overlay}
      </div>
      {footer}
    </div>
  );
}

interface UploadBoxProps {
  label: string;
  required?: boolean;
  hint?: string;
  hintBeforeUpload?: boolean;
  multi?: boolean;
  thumbs?: string[];
  thumbSize?: 'square' | 'wide';
  purpose?: UploadUrlRequest['purpose'];
  assets?: UploadedAsset[];
  onAssetsChange?: (assets: UploadedAsset[]) => void;
  selectedAssetId?: string;
  onAssetPreview?: (asset: UploadedAsset | null) => void;
  disabled?: boolean;
  maxAssets?: number;
  accept?: string;
}

export function UploadField({
  label,
  required,
  hint,
  hintBeforeUpload = false,
  multi,
  thumbs = [],
  thumbSize = 'square',
  purpose,
  assets,
  onAssetsChange,
  selectedAssetId,
  onAssetPreview,
  disabled = false,
  maxAssets,
  accept = 'image/*,video/*,audio/*',
}: UploadBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { upload, uploading, error: uploadError } = useFileUpload(purpose ?? 'reference');
  const displayThumbs = assets?.map((item) => item.previewUrl) ?? thumbs;
  const hintNode = hint ? <p className="ws-ev-hint">{hint}</p> : null;
  const reachedAssetLimit = maxAssets != null && displayThumbs.length >= maxAssets;

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !purpose || !onAssetsChange || disabled || reachedAssetLimit) return;

    const uploaded = await upload(file);
    if (!uploaded) return;

    if (!multi && assets?.some((asset) => asset.assetId === selectedAssetId)) {
      onAssetPreview?.(null);
    }
    const nextAssets = multi ? [...(assets ?? []), uploaded] : [uploaded];
    onAssetsChange(maxAssets == null ? nextAssets : nextAssets.slice(0, maxAssets));
  };

  const handleRemove = (index: number) => {
    if (!onAssetsChange || !assets) return;
    const removed = assets[index];
    onAssetsChange(assets.filter((_, itemIndex) => itemIndex !== index));
    if (removed?.assetId === selectedAssetId) onAssetPreview?.(null);
  };

  const handlePreviewKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    asset: UploadedAsset,
  ) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onAssetPreview?.(asset);
  };

  const openPicker = () => {
    if (!disabled && !reachedAssetLimit && purpose && onAssetsChange) {
      inputRef.current?.click();
    }
  };

  return (
    <div className={`ws-ev-field${disabled ? ' ws-ev-field--disabled' : ''}`}>
      <label className="ws-ev-label">
        {required && <span className="ws-ev-required">*</span>} {label}
      </label>
      {hintBeforeUpload && hintNode}
      <div className={`ws-ev-upload-row${multi ? ' ws-ev-upload-row--multi' : ''}`}>
        {displayThumbs.map((src, index) => {
          const asset = assets?.[index];
          return (
          <div
            key={asset?.assetId ?? src}
            className={`ws-ev-thumb${thumbSize === 'wide' ? ' ws-ev-thumb--wide' : ''}${
              asset?.assetId === selectedAssetId ? ' ws-ev-thumb--selected' : ''
            }${asset?.mediaType === 'audio' ? ' ws-ev-thumb--audio' : ''}`}
            role={asset && onAssetPreview ? 'button' : undefined}
            tabIndex={asset && onAssetPreview ? 0 : undefined}
            aria-label={asset && onAssetPreview ? `Preview ${asset.fileName}` : undefined}
            onClick={() => (asset ? onAssetPreview?.(asset) : undefined)}
            onKeyDown={(event) => (asset ? handlePreviewKeyDown(event, asset) : undefined)}
          >
            {asset?.mediaType === 'video' ? (
              <video
                src={src}
                muted
                playsInline
                preload="metadata"
                aria-hidden="true"
                onLoadedMetadata={(event) => {
                  const duration = event.currentTarget.duration;
                  if (Number.isFinite(duration) && duration > 0) {
                    event.currentTarget.currentTime = Math.min(0.1, duration / 2);
                  }
                }}
              />
            ) : asset?.mediaType === 'audio' || asset?.mediaType === 'file' ? (
              <span className="ws-ev-thumb-file">{asset.fileName}</span>
            ) : (
              <img src={src} alt="" />
            )}
            <button
              type="button"
              className="ws-ev-thumb-remove"
              aria-label="Remove"
              onClick={(event) => {
                event.stopPropagation();
                if (onAssetsChange) handleRemove(index);
              }}
            >
              <X size={12} />
            </button>
          </div>
          );
        })}
        <button
          type="button"
          className="ws-ev-upload-btn"
          aria-label="Upload"
          onClick={openPicker}
          disabled={uploading || disabled || reachedAssetLimit}
        >
          {uploading ? (
            <LoaderCircle size={24} className="ws-queue-spinner" strokeWidth={2} />
          ) : (
            <Plus size={28} strokeWidth={1.5} />
          )}
        </button>
        {purpose && onAssetsChange && (
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="ws-ev-file-input"
            disabled={disabled}
            onChange={handleFileChange}
          />
        )}
      </div>
      {uploadError && (
        <p className="ws-ev-upload-error" role="alert">
          {uploadError}
        </p>
      )}
      {!hintBeforeUpload && hintNode}
    </div>
  );
}

interface TextAreaFieldProps {
  label: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  showClear?: boolean;
}

export function TextAreaField({
  label,
  required,
  placeholder,
  defaultValue = '',
  value,
  onChange,
  showClear,
}: TextAreaFieldProps) {
  const [internalValue, setInternalValue] = useFeatureParameter(`textarea:${label}`, defaultValue);
  const currentValue = value ?? internalValue;

  const updateValue = (next: string) => {
    if (value === undefined) setInternalValue(next);
    onChange?.(next);
  };

  return (
    <div className="ws-ev-field">
      <div className="ws-ev-label-row">
        <label className="ws-ev-label">
          {required && <span className="ws-ev-required">*</span>} {label}
        </label>
      </div>
      <div className="ws-ev-textarea-wrap">
        <textarea
          className="ws-ev-textarea"
          placeholder={placeholder}
          rows={5}
          value={currentValue}
          onChange={(e) => updateValue(e.target.value)}
        />
        {showClear && (
          <button
            type="button"
            className="ws-ev-clear-link ws-ev-clear-link--inside"
            onClick={() => updateValue('')}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

interface ToggleFieldProps {
  label: string;
  defaultOn?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
}

export function ToggleField({
  label,
  defaultOn = false,
  checked,
  onChange,
  disabled = false,
}: ToggleFieldProps) {
  const controlled = checked !== undefined;
  const [internalChecked, setInternalChecked] = useFeatureParameter(`toggle:${label}`, defaultOn);
  const selected = controlled ? checked : internalChecked;

  return (
    <div
      className={`ws-ev-toggle-field${disabled ? ' ws-ev-toggle-field--disabled' : ''}`}
    >
      <span className="ws-ev-toggle-label">{label}</span>
      <label className="ws-ev-toggle">
        <input
          type="checkbox"
          checked={selected}
          disabled={disabled}
          onChange={(event) => {
            if (disabled) return;
            if (!controlled) setInternalChecked(event.target.checked);
            onChange?.(event.target.checked);
          }}
        />
        <span className="ws-ev-toggle-track" />
      </label>
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  options: string[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
}

export function SelectField({
  label,
  options,
  defaultValue,
  value,
  onChange,
  required,
  disabled = false,
}: SelectFieldProps) {
  const controlled = value !== undefined;
  const initial = defaultValue ?? options[0] ?? '';
  const [internalValue, setInternalValue] = useFeatureParameter(`select:${label}`, initial);
  const selected = controlled ? value : internalValue;
  return (
    <div className={`ws-ev-select-field${disabled ? ' ws-ev-select-field--disabled' : ''}`}>
      <label className="ws-ev-select-label">
        {required && <span className="ws-ev-required">*</span>} {label}
      </label>
      <select
        className="ws-ev-select"
        value={selected}
        disabled={disabled}
        onChange={(event) => {
          if (!controlled) setInternalValue(event.target.value);
          onChange?.(event.target.value);
        }}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ModelSelection({
  models,
  value,
  onChange,
  loading = false,
}: {
  models?: Array<{ modelId: string; displayName: string }>;
  value?: string;
  onChange?: (modelId: string) => void;
  loading?: boolean;
} = {}) {
  const fallback = [
    { modelId: 'fast-model', displayName: 'fast model' },
    { modelId: 'quality-model', displayName: 'quality model' },
  ];
  const options = models && models.length > 0 ? models : fallback;
  const selected = value ?? options[0]?.modelId;

  return (
    <div className="ws-ev-model-select">
      <span className="ws-ev-model-label">Model selection</span>
      <select
        className="ws-ev-select ws-ev-select--inline ws-ev-select--pill"
        value={selected}
        disabled={loading || options.length === 0}
        onChange={(event) => onChange?.(event.target.value)}
      >
        {loading && <option value="">Loading...</option>}
        {options.map((model) => (
          <option key={model.modelId} value={model.modelId}>
            {model.displayName}
          </option>
        ))}
      </select>
    </div>
  );
}

const ASPECT_RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16'] as const;

export function AspectRatioField({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (ratio: string) => void;
} = {}) {
  const [internal, setInternal] = useFeatureParameter('aspectRatio', '1:1');
  const selected = value ?? internal;

  const selectRatio = (ratio: string) => {
    if (value === undefined) setInternal(ratio);
    onChange?.(ratio);
  };

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-select-label">Aspect ratio</label>
      <div className="ws-ev-ratio-row">
        {ASPECT_RATIOS.map((ratio) => (
          <button
            key={ratio}
            type="button"
            className={`ws-ev-ratio-btn${selected === ratio ? ' active' : ''}`}
            onClick={() => selectRatio(ratio)}
          >
            <span className={`ws-ev-ratio-box ws-ev-ratio-box--${ratio.replace(':', '-')}`} />
            <span className="ws-ev-ratio-label">{ratio}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ResolutionField({
  name = 'resolution',
  value,
  onChange,
}: {
  name?: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  const [internal, setInternal] = useFeatureParameter(`resolution:${name}`, '720P');
  const selected = value ?? internal;

  const select = (opt: string) => {
    if (value === undefined) setInternal(opt);
    onChange?.(opt);
  };

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-select-label">Resolution</label>
      <div className="ws-ev-radio-row">
        {['720P', '1080P'].map((opt) => (
          <label key={opt} className="ws-ev-radio">
            <input
              type="radio"
              name={name}
              value={opt}
              checked={selected === opt}
              onChange={() => select(opt)}
            />
            <span className="ws-ev-radio-mark" />
            <span>{opt}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function DurationField({
  value,
  onChange,
  min = 5,
  max = 60,
}: {
  value?: number;
  onChange?: (seconds: number) => void;
  min?: number;
  max?: number;
} = {}) {
  const [internal, setInternal] = useFeatureParameter('duration', 20);
  const selected = value ?? internal;

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-select-label">Duration</label>
      <div className="ws-ev-duration-row">
        <input
          type="range"
          className="ws-ev-duration-slider"
          min={min}
          max={max}
          step={1}
          value={selected}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (value === undefined) setInternal(next);
            onChange?.(next);
          }}
        />
        <span className="ws-ev-duration-value">{selected} s</span>
      </div>
    </div>
  );
}

export function ModelPhotoField({
  thumbs = [],
  hint = 'Supports up to 10 PNG or JPG images, up to 2 character images',
  assets,
  onAssetsChange,
  disableCharacter,
  onDisableCharacterChange,
}: {
  thumbs?: string[];
  hint?: string;
  assets?: UploadedAsset[];
  onAssetsChange?: (assets: UploadedAsset[]) => void;
  disableCharacter?: boolean;
  onDisableCharacterChange?: (disabled: boolean) => void;
}) {
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const [fallbackThumbs, setFallbackThumbs] = useState(thumbs);
  const disabled = Boolean(disableCharacter);

  useEffect(() => {
    if (!disabled) return;
    setFallbackThumbs([]);
    if (assets?.length) onAssetsChange?.([]);
  }, [disabled, assets, onAssetsChange]);

  const handleDisableCharacterChange = (nextDisabled: boolean) => {
    if (nextDisabled) {
      setFallbackThumbs([]);
      onAssetsChange?.([]);
    }
    onDisableCharacterChange?.(nextDisabled);
  };

  // Prefer real upload when assets handlers provided
  if (assets !== undefined && onAssetsChange) {
    return (
      <div className="ws-ev-field ws-ev-model-photo-field">
        <div className="ws-ev-model-photo-row">
          <div className={`ws-ev-model-photo-upload${disabled ? ' ws-ev-model-photo-upload--disabled' : ''}`}>
            <UploadField
              label="Upload Model Photo"
              multi
              purpose="reference"
              assets={assets}
              onAssetsChange={onAssetsChange}
              hint={hint}
              disabled={disabled}
            />
          </div>
          <ToggleField
            label="Disable Character"
            checked={disabled}
            onChange={handleDisableCharacterChange}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="ws-ev-field ws-ev-model-photo-field">
      <label className="ws-ev-label">Upload Model Photo</label>
      <div className="ws-ev-model-photo-row">
        <div className={`ws-ev-model-photo-upload${disabled ? ' ws-ev-model-photo-upload--disabled' : ''}`}>
          <div className="ws-ev-upload-row ws-ev-upload-row--multi">
            {fallbackThumbs.map((src) => (
              <div key={src} className="ws-ev-thumb">
                <img src={src} alt="" />
                <button type="button" className="ws-ev-thumb-remove" aria-label="Remove" onClick={() => setFallbackThumbs((current) => current.filter((item) => item !== src))}>
                  <X size={12} />
                </button>
              </div>
            ))}
            <button type="button" className="ws-ev-upload-btn" aria-label="Upload" disabled={disabled} onClick={() => fallbackInputRef.current?.click()}>
              <Plus size={28} strokeWidth={1.5} />
            </button>
            <input
              ref={fallbackInputRef}
              type="file"
              accept="image/png,image/jpeg"
              hidden
              disabled={disabled}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) setFallbackThumbs((current) => [...current, URL.createObjectURL(file)].slice(0, 10));
              }}
            />
          </div>
          <p className="ws-ev-hint">{hint}</p>
        </div>
        <ToggleField
          label="Disable Character"
          checked={disabled}
          onChange={handleDisableCharacterChange}
        />
      </div>
    </div>
  );
}

export function GenerateActionBar({
  points = 68,
  onGenerate,
  generating = false,
  disabled = false,
  onClear,
  error,
  models,
  modelCode,
  onModelChange,
  modelsLoading = false,
}: {
  points?: number;
  onGenerate?: () => void;
  generating?: boolean;
  disabled?: boolean;
  onClear?: () => void;
  error?: string | null;
  models?: Array<{ modelId: string; displayName: string }>;
  modelCode?: string;
  onModelChange?: (modelId: string) => void;
  modelsLoading?: boolean;
}) {
  return (
    <div className="ws-ev-actions ws-ev-actions--with-model">
      <ModelSelection
        models={models}
        value={modelCode}
        onChange={onModelChange}
        loading={modelsLoading}
      />
      <div className="ws-ev-action-btns">
        {error && <p className="ws-ev-generate-error">{error}</p>}
        <button
          type="button"
          className="ws-ev-btn-generate"
          onClick={onGenerate}
          disabled={disabled || generating}
        >
          {generating ? 'Generating...' : 'Generate'} <span>{points} points</span>
        </button>
        <button type="button" className="ws-ev-btn-clear" onClick={onClear}>
          Clear parameters
        </button>
      </div>
    </div>
  );
}

interface ActionFooterProps {
  points?: number;
  onClear?: () => void;
  onGenerate?: () => void;
  generating?: boolean;
  disabled?: boolean;
  error?: string | null;
}

export function ActionFooter({
  points = 68,
  onClear,
  onGenerate,
  generating = false,
  disabled = false,
  error,
}: ActionFooterProps) {
  return (
    <div className="ws-ev-actions">
      {error && <p className="ws-ev-generate-error">{error}</p>}
      <button
        type="button"
        className="ws-ev-btn-generate"
        onClick={onGenerate}
        disabled={disabled || generating}
      >
        {generating ? 'Generating...' : 'Generate'} <span>{points} points</span>
      </button>
      <button type="button" className="ws-ev-btn-clear" onClick={onClear}>
        Clear parameters
      </button>
    </div>
  );
}

interface EcommerceVideoShellProps {
  featureCode: string;
  preview: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  actions?: ReactNode;
}

export function EcommerceVideoShell({
  featureCode,
  preview,
  children,
  footer,
  actions,
}: EcommerceVideoShellProps) {
  return (
    <FeatureParameterProvider featureCode={featureCode}>
      <div className="ws-ev-page">
        <div className="ws-ev-center">
          <div className="ws-ev-workspace">
            <div className="ws-ev-preview-col">{preview}</div>
            <div className="ws-ev-form-col">
              <div className="ws-ev-form-scroll">
                <EcommerceVideoTabs />
                <div className="ws-ev-form-fields">{children}</div>
                {footer}
              </div>
            </div>
          </div>
          <div className="ws-ev-footer">{actions ?? <ActionFooter />}</div>
        </div>
      </div>
    </FeatureParameterProvider>
  );
}
