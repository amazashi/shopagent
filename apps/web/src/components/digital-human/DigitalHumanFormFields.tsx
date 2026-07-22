import { LoaderCircle, Pause, Play, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFileUpload } from '@/hooks/useFileUpload';
import type { UploadedAsset } from '@/hooks/useFileUpload';
import { useAssetLibrary } from '@/hooks/useAssetLibrary';
import { useTaskPolling } from '@/hooks/useTaskPolling';
import { useVoicePresets } from '@/hooks/useVoicePresets';
import { useFeatureParameter } from '@/hooks/useFeatureParameters';
import { isVideoUrl } from '@/shared/media/actions';
import { taskApi } from '@/api/task';

const AVATAR_LIBRARY_TABS = ['All', 'My Avatars', 'Public Avatars'] as const;

export type SelectedVideo = {
  id: string;
  name: string;
  image: string;
};

export type SelectedAudio = {
  name: string;
  url: string;
  assetId?: string;
};

const VOICE_LIBRARY_TABS = ['All', 'My Voices', 'Public Voices'] as const;

function MediaThumbnail({ src, alt }: { src?: string; alt: string }) {
  if (!src) return <div className="ws-dh-avatar-card-generating" />;
  if (!isVideoUrl(src)) return <img src={src} alt={alt} />;

  return (
    <video
      src={src}
      muted
      playsInline
      preload="metadata"
      aria-label={alt}
      onLoadedMetadata={(event) => {
        const duration = event.currentTarget.duration;
        if (Number.isFinite(duration) && duration > 0) {
          event.currentTarget.currentTime = Math.min(0.1, duration / 2);
        }
      }}
    />
  );
}

function ResourceNewSection({
  description,
  uploadLabel,
  purpose,
  accept,
  featureCode,
  modelCode,
  onCreated,
}: {
  description: ReactNode;
  uploadLabel: string;
  purpose: 'avatar' | 'audio';
  accept: string;
  featureCode: 'avatar_create' | 'voice_clone';
  modelCode: 'hifly-avatar-create' | 'hifly-voice-clone';
  onCreated: (assetId: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [asset, setAsset] = useState<UploadedAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [trainingTaskId, setTrainingTaskId] = useState<string | null>(null);
  const [trainingAssetId, setTrainingAssetId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { upload, uploading, error: uploadError } = useFileUpload(purpose);

  const storageKey = `shopagent:resource-training:${featureCode}`;

  useEffect(() => {
    const raw = window.sessionStorage.getItem(storageKey);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as { taskId?: string; assetId?: string };
      if (saved.taskId && saved.assetId) {
        setTrainingTaskId(saved.taskId);
        setTrainingAssetId(saved.assetId);
        setBusy(true);
      }
    } catch {
      window.sessionStorage.removeItem(storageKey);
    }
  }, [storageKey]);

  const { task: trainingTask } = useTaskPolling(trainingTaskId, {
    intervalMs: 3000,
    onTerminal: (task) => {
      setBusy(false);
      window.sessionStorage.removeItem(storageKey);
      if (task.status === 'succeeded') {
        window.dispatchEvent(new CustomEvent('shopagent:assets-changed'));
        void onCreated(trainingAssetId);
        setAsset(null);
        setName('');
        setError(null);
      } else {
        setError(task.error?.message ?? 'Resource training failed');
      }
      setTrainingTaskId(null);
      setTrainingAssetId('');
    },
  });

  const selectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = await upload(file);
    if (result) {
      setAsset(result);
      if (!name) setName(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const confirm = async () => {
    if (!asset || !name.trim()) return;
    setBusy(true);
    setError(null);
    const input =
      featureCode === 'voice_clone'
        ? { name: name.trim(), audioAssetId: asset.assetId }
        : asset.mediaType === 'image'
          ? { name: name.trim(), imageAssetId: asset.assetId }
          : { name: name.trim(), videoAssetId: asset.assetId };
    try {
      const quote = await taskApi.quote({ featureCode, modelCode, input });
      const task = await taskApi.create({
        featureCode,
        modelCode,
        quoteId: quote.quoteId,
        input,
      });
      setTrainingTaskId(task.id);
      setTrainingAssetId(asset.assetId);
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({ taskId: task.id, assetId: asset.assetId }),
      );
      window.dispatchEvent(new CustomEvent('shopagent:assets-changed'));
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'Failed to start training');
    }
  };

  return (
    <section className="ws-dh-avatar-section">
      <h3 className="ws-dh-section-title">New</h3>
      <p className="ws-dh-section-desc">{description}</p>

      <div className="ws-dh-avatar-new-row">
        <button type="button" className="ws-ev-upload-btn" aria-label={uploadLabel} onClick={() => inputRef.current?.click()} disabled={uploading}>
          {uploading ? <LoaderCircle size={24} className="ws-queue-spinner" /> : <Plus size={24} strokeWidth={1.5} />}
        </button>
        <input ref={inputRef} type="file" accept={accept} hidden onChange={(event) => void selectFile(event)} />
        <input
          className="ws-dh-name-input"
          type="text"
          placeholder="Enter name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="button" className="ws-ev-btn-confirm" onClick={() => void confirm()} disabled={!asset || !name.trim() || busy}>
          <span>{busy ? `Training ${trainingTask?.progress ?? 0}%` : 'Confirm'}</span>
          <span>68 points</span>
        </button>
      </div>
      {(error || uploadError) && (
        <p className="ws-ev-upload-error" role="alert">{error || uploadError}</p>
      )}
    </section>
  );
}

function VoiceLibrarySection({
  selectedId,
  onSelect,
}: {
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<(typeof VOICE_LIBRARY_TABS)[number]>('All');
  const [audition, setAudition] = useState<SelectedAudio | null>(null);
  const { items, loading, removeItem } = useAssetLibrary('voice');
  const { items: presets } = useVoicePresets();

  const filtered = items.filter((item) => {
    if (activeTab === 'All') return true;
    if (activeTab === 'My Voices') return item.scope === 'mine';
    return item.scope === 'public';
  });

  return (
    <section className="ws-dh-avatar-section ws-dh-voice-library">
      <div className="ws-dh-voice-library-header">
        <h3 className="ws-dh-section-title">Voice Library</h3>
        <div className="ws-dh-voice-library-tabs" role="tablist" aria-label="Voice library filters">
          {VOICE_LIBRARY_TABS.map((tab) => (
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

      <div className="ws-dh-voice-preset-row">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`ws-dh-voice-preset${selectedId === preset.id ? ' selected' : ''}`}
            onClick={() => onSelect(preset.id)}
          >
            {preset.name}
          </button>
        ))}
      </div>

      {loading && <p className="ws-dh-library-loading">Loading voices...</p>}

      <div className="ws-dh-voice-grid">
        {filtered.map((item) => (
          <article
            key={item.id}
            className={`ws-dh-voice-card${selectedId === item.id ? ' selected' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => item.status === 'ready' && onSelect(item.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (item.status === 'ready') onSelect(item.id);
              }
            }}
          >
            {item.status === 'generating' ? (
              <div className="ws-dh-voice-card-generating" style={{ background: item.gradient }}>
                <LoaderCircle size={24} className="ws-queue-spinner" strokeWidth={2.5} />
              </div>
            ) : item.previewUrl ? (
              <>
                <img src={item.previewUrl} alt="" />
                <button
                  type="button"
                  className="ws-dh-voice-card-play"
                  aria-label="Open voice preview"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (item.previewUrl) {
                      setAudition({ name: item.name, url: item.previewUrl, assetId: item.id });
                    }
                  }}
                >
                  <span className="ws-dh-voice-card-play-icon">
                    <Play size={14} fill="currentColor" />
                  </span>
                </button>
              </>
            ) : (
              <div
                className="ws-dh-voice-card-generating"
                style={{ background: item.gradient }}
                aria-hidden="true"
              >
                <span>{item.name.slice(0, 1).toUpperCase()}</span>
              </div>
            )}
            <span className="ws-dh-voice-card-name">{item.name}</span>
            {item.status === 'ready' && item.scope === 'mine' && (
              <button
                type="button"
                className="ws-dh-voice-card-remove"
                aria-label="Remove voice"
                onClick={(event) => { event.stopPropagation(); void removeItem(item.id); }}
              >
                <X size={12} />
              </button>
            )}
          </article>
        ))}
      </div>
      {audition && (
        <div className="ws-dh-voice-audition">
          <AudioPreviewBar value={audition} onClear={() => setAudition(null)} />
        </div>
      )}
    </section>
  );
}

function AvatarLibrarySection({
  selectedId,
  onSelect,
}: {
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<(typeof AVATAR_LIBRARY_TABS)[number]>('All');
  const { items, loading, removeItem } = useAssetLibrary('avatar');

  const filtered = items.filter((item) => {
    if (activeTab === 'All') return true;
    if (activeTab === 'My Avatars') return item.scope === 'mine';
    return item.scope === 'public';
  });

  return (
    <section className="ws-dh-avatar-section ws-dh-avatar-library">
      <div className="ws-dh-voice-library-header">
        <h3 className="ws-dh-section-title">Avatar Library</h3>
        <div className="ws-dh-voice-library-tabs" role="tablist" aria-label="Avatar library filters">
          {AVATAR_LIBRARY_TABS.map((tab) => (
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

      {loading && <p className="ws-dh-library-loading">Loading avatars...</p>}

      <div className="ws-dh-avatar-grid">
        {filtered.map((item) => (
          <article
            key={item.id}
            className={`ws-dh-avatar-card${selectedId === item.id ? ' selected' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => item.status === 'ready' && onSelect(item.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                if (item.status === 'ready') onSelect(item.id);
              }
            }}
          >
            {item.status === 'generating' ? (
              <div className="ws-dh-avatar-card-generating" style={{ background: item.gradient }}>
                <LoaderCircle size={24} className="ws-queue-spinner" strokeWidth={2.5} />
              </div>
            ) : (
              <MediaThumbnail src={item.previewUrl} alt={item.name} />
            )}
            <span className="ws-dh-avatar-card-name">{item.name}</span>
            {item.status === 'ready' && item.scope === 'mine' && (
              <button
                type="button"
                className="ws-dh-avatar-card-remove"
                aria-label="Remove avatar"
                onClick={(event) => { event.stopPropagation(); void removeItem(item.id); }}
              >
                <X size={12} />
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export function VoiceCloningPanel({
  selectedVoiceId,
  onSelectVoice,
}: {
  selectedVoiceId: string;
  onSelectVoice: (id: string) => void;
}) {
  return (
    <div className="ws-dh-avatar-panel">
      <h2 className="ws-dh-panel-title">Voice Cloning</h2>
      <ResourceNewSection
        uploadLabel="Upload voice clone"
        purpose="audio"
        featureCode="voice_clone"
        modelCode="hifly-voice-clone"
        accept="audio/mpeg,audio/mp4,audio/wav,.mp3,.m4a,.wav"
        onCreated={async () => { window.dispatchEvent(new CustomEvent('shopagent:assets-changed')); }}
        description={
          <>
            Upload Voice Clone.{' '}
            <em>Supported formats: MP3, M4A, WAV. Max size: 20MB. Duration: 5s–3min.</em>
          </>
        }
      />
      <VoiceLibrarySection selectedId={selectedVoiceId} onSelect={onSelectVoice} />
    </div>
  );
}

export function AvatarPanel({
  selectedAvatarId,
  onSelectAvatar,
}: {
  selectedAvatarId: string;
  onSelectAvatar: (id: string) => void;
}) {
  return (
    <div className="ws-dh-avatar-panel">
      <h2 className="ws-dh-panel-title">Avatar</h2>
      <ResourceNewSection
        uploadLabel="Upload avatar"
        purpose="avatar"
        featureCode="avatar_create"
        modelCode="hifly-avatar-create"
        accept="image/png,image/jpeg,video/mp4,video/quicktime"
        onCreated={async () => { window.dispatchEvent(new CustomEvent('shopagent:assets-changed')); }}
        description={
          <>
            Create Digital Avatar ,{' '}
            <em>Upload videos and images. Supported formats: MP4, MOV, PNG, JPG, JPEG.</em>
          </>
        }
      />
      <AvatarLibrarySection selectedId={selectedAvatarId} onSelect={onSelectAvatar} />
    </div>
  );
}

export function SelectedFooter({ onConfirm }: { onConfirm?: () => void }) {
  return (
    <div className="ws-ev-actions ws-ev-actions--end">
      <button type="button" className="ws-ev-btn-selected" onClick={onConfirm}>
        selected
      </button>
    </div>
  );
}

export function VoiceSelectField({
  value,
  voiceId,
  previewUrl,
  preserved,
  returnTo = '/digital-human/text-channel',
}: {
  value: string;
  voiceId?: string | null;
  previewUrl?: string;
  preserved?: Record<string, unknown>;
  returnTo?: string;
}) {
  const navigate = useNavigate();
  const openSelector = () =>
    navigate('/digital-human/voice-cloning', {
      state: {
        returnTo,
        currentVoice: value,
        currentVoiceId: voiceId,
        preserved,
      },
    });

  return (
    <div className="ws-ev-select-field">
      <label className="ws-ev-select-label">
        <span className="ws-ev-required">*</span> Select Voice
      </label>
      {previewUrl ? (
        <div className="ws-dh-selected-voice-row">
          <AudioPreviewBar
            value={{ name: value, url: previewUrl, assetId: voiceId ?? undefined }}
          />
          <button
            type="button"
            className="ws-dh-selected-voice-change"
            onClick={openSelector}
          >
            Change
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="ws-ev-select ws-ev-select-trigger"
          onClick={openSelector}
        >
          {value}
        </button>
      )}
    </div>
  );
}

export function VideoSelectField({
  value,
  preserved,
  onClear,
  returnTo = '/digital-human/text-channel',
}: {
  value: SelectedVideo | null;
  preserved?: Record<string, unknown>;
  onClear?: () => void;
  returnTo?: string;
}) {
  const navigate = useNavigate();

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-label">
        <span className="ws-ev-required">*</span> Select Video
      </label>
      <div className="ws-ev-upload-row">
        {value && (
          <div className="ws-ev-thumb">
            <MediaThumbnail src={value.image} alt={value.name} />
            <button
              type="button"
              className="ws-ev-thumb-remove"
              aria-label="Remove"
              onClick={onClear}
            >
              <X size={12} />
            </button>
          </div>
        )}
        {!value && (
          <button
            type="button"
            className="ws-ev-upload-btn"
            aria-label="Select video"
            onClick={() =>
              navigate('/digital-human/avatar', {
                state: {
                  returnTo,
                  preserved,
                },
              })
            }
          >
            <Plus size={28} strokeWidth={1.5} />
          </button>
        )}
      </div>
    </div>
  );
}

export function AudioUploadField({
  value,
  onChange,
  onClear,
}: {
  value: SelectedAudio | null;
  onChange: (audio: SelectedAudio) => void;
  onClear?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { upload, uploading, error: uploadError } = useFileUpload('audio');

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    onChange({
      name: file.name,
      url: previewUrl,
    });
    event.target.value = '';

    const uploaded = await upload(file);
    if (uploaded) {
      onChange({
        name: file.name,
        url: uploaded.previewUrl,
        assetId: uploaded.assetId,
      });
      if (uploaded.previewUrl !== previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    } else {
      URL.revokeObjectURL(previewUrl);
      onClear?.();
    }
  };

  return (
    <div className="ws-ev-field">
      <label className="ws-ev-label">
        <span className="ws-ev-required">*</span> Upload Audio
      </label>
      <div className={`ws-ev-upload-row${value ? ' ws-ev-upload-row--audio' : ''}`}>
        {value ? (
          <AudioPreviewBar value={value} onClear={onClear} />
        ) : (
          <button
            type="button"
            className="ws-ev-upload-btn"
            aria-label="Upload audio"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? (
              <LoaderCircle size={24} className="ws-queue-spinner" strokeWidth={2} />
            ) : (
              <Plus size={28} strokeWidth={1.5} />
            )}
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="audio/*,.mp3,.m4a,.wav"
          className="ws-ev-file-input"
          onChange={handleFileChange}
        />
      </div>
      {uploadError && (
        <p className="ws-ev-upload-error" role="alert">
          {uploadError}
        </p>
      )}
    </div>
  );
}

function formatAudioTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function AudioPreviewBar({
  value,
  onClear,
}: {
  value: SelectedAudio;
  onClear?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [value.url]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
    };
  }, []);

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }

    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  const handleSeek = (event: MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    const track = trackRef.current;
    if (!audio || !track || !duration) return;

    const rect = track.getBoundingClientRect();
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const handleRemove = () => {
    audioRef.current?.pause();
    setPlaying(false);
    onClear?.();
  };

  return (
    <div className="ws-ev-audio-bar">
      <button
        type="button"
        className="ws-ev-audio-bar-play"
        aria-label={playing ? 'Pause audio' : 'Play audio'}
        onClick={togglePlay}
      >
        {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>

      <div className="ws-ev-audio-bar-body">
        <span className="ws-ev-audio-bar-name" title={value.name}>
          {value.name}
        </span>
        <div className="ws-ev-audio-bar-wave" aria-hidden>
          {Array.from({ length: 28 }, (_, index) => (
            <span
              key={index}
              className={`ws-ev-audio-bar-wave-bar${playing ? ' playing' : ''}`}
              style={{ animationDelay: `${index * 0.04}s` }}
            />
          ))}
        </div>
        <div className="ws-ev-audio-bar-track-wrap">
          <div
            ref={trackRef}
            className="ws-ev-audio-bar-track"
            role="slider"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={currentTime}
            aria-label="Audio progress"
            onClick={handleSeek}
          >
            <div className="ws-ev-audio-bar-progress" style={{ width: `${progress}%` }} />
          </div>
          <span className="ws-ev-audio-bar-time">
            {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
          </span>
        </div>
      </div>

      {onClear && (
        <button
          type="button"
          className="ws-ev-audio-bar-remove"
          aria-label="Remove audio"
          onClick={handleRemove}
        >
          <X size={14} />
        </button>
      )}

      <audio
        ref={audioRef}
        src={value.url}
        preload="metadata"
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />
    </div>
  );
}

export function SubtitlesField({
  enabled: controlledEnabled,
  onEnabledChange,
  selectedVideo,
  returnTo = '/digital-human/text-channel',
}: {
  enabled?: boolean;
  onEnabledChange?: (enabled: boolean) => void;
  selectedVideo?: SelectedVideo | null;
  returnTo?: string;
} = {}) {
  const [internalEnabled, setInternalEnabled] = useFeatureParameter('subtitles', false);
  const controlled = controlledEnabled !== undefined;
  const enabled = controlled ? controlledEnabled : internalEnabled;
  const navigate = useNavigate();

  const updateEnabled = (nextEnabled: boolean) => {
    if (!controlled) setInternalEnabled(nextEnabled);
    onEnabledChange?.(nextEnabled);
  };

  return (
    <div className="ws-ev-field">
      <div className="ws-ev-subtitles-row">
        <div className="ws-ev-subtitles-main">
          <span className="ws-ev-toggle-label">Subtitles</span>
          <label className="ws-ev-toggle">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => updateEnabled(event.target.checked)}
            />
            <span className="ws-ev-toggle-track" />
          </label>
        </div>
        {enabled && (
          <button
            type="button"
            className="ws-ev-subtitles-link"
            onClick={() =>
              navigate('/digital-human/subtitle-style', {
                state: { selectedVideo, returnTo },
              })
            }
          >
            Customize Subtitle Style &gt;
          </button>
        )}
      </div>
    </div>
  );
}
