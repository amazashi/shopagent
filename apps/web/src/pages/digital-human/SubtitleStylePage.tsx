import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SubtitleStyleConfig } from '@/api/content';
import { useSubtitleStyle } from '@/hooks/useSubtitleStyle';
import { usePersistentFeatureState } from '@/hooks/useFeatureParameters';
import type { SelectedVideo } from '@/components/digital-human/DigitalHumanFormFields';
import { isVideoUrl } from '@/shared/media/actions';
import {
  DEFAULT_SUBTITLE_PREVIEW_POSITION,
  type HiflySubtitleParams,
  type SubtitlePreviewPosition,
} from '@/features/digital-human/subtitle-settings';

const PARAMETER_SCOPE_CODE = 'digital_human_text';

function ColorSwatchField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="ws-subtitle-setting-row">
      <span className="ws-subtitle-setting-label">{label}</span>
      <label className="ws-subtitle-color-field">
        <input
          type="color"
          className="ws-subtitle-color-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="ws-subtitle-color-swatch" style={{ backgroundColor: value }} />
      </label>
    </div>
  );
}

function SubtitleStyleForm({
  config,
  selectedVideo,
  onConfirm,
}: {
  config: SubtitleStyleConfig;
  selectedVideo: SelectedVideo | null;
  onConfirm: (params: HiflySubtitleParams) => void;
}) {
  const [font, setFont] = usePersistentFeatureState(PARAMETER_SCOPE_CODE, 'subtitleFont', config.defaultFont);
  const [size, setSize] = usePersistentFeatureState(PARAMETER_SCOPE_CODE, 'subtitleSize', config.defaultSize);
  const [fontColor, setFontColor] = usePersistentFeatureState(PARAMETER_SCOPE_CODE, 'subtitleFontColor', config.defaultFontColor);
  const [strokeColor, setStrokeColor] = usePersistentFeatureState(PARAMETER_SCOPE_CODE, 'subtitleStrokeColor', config.defaultStrokeColor);
  const [position, setPosition] = usePersistentFeatureState<SubtitlePreviewPosition>(
    PARAMETER_SCOPE_CODE,
    'subtitlePreviewPosition',
    DEFAULT_SUBTITLE_PREVIEW_POSITION,
  );
  const [mediaSize, setMediaSize] = useState({ width: 720, height: 1280 });
  const [dragging, setDragging] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const subtitleRef = useRef<HTMLSpanElement>(null);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!config.fonts.includes(font)) setFont(config.defaultFont);
  }, [config.defaultFont, config.fonts, font, setFont]);

  const moveSubtitle = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!dragging) return;
    const preview = previewRef.current;
    const subtitle = subtitleRef.current;
    if (!preview || !subtitle) return;

    const previewRect = preview.getBoundingClientRect();
    const subtitleRect = subtitle.getBoundingClientRect();
    const halfWidthRatio = Math.min(0.49, subtitleRect.width / 2 / previewRect.width);
    const halfHeightRatio = Math.min(0.49, subtitleRect.height / 2 / previewRect.height);
    const x = (event.clientX - dragOffsetRef.current.x - previewRect.left) / previewRect.width;
    const y = (event.clientY - dragOffsetRef.current.y - previewRect.top) / previewRect.height;

    setPosition({
      x: Math.max(halfWidthRatio, Math.min(1 - halfWidthRatio, x)),
      y: Math.max(halfHeightRatio, Math.min(1 - halfHeightRatio, y)),
    });
  };

  const startDragging = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const subtitleRect = event.currentTarget.getBoundingClientRect();
    dragOffsetRef.current = {
      x: event.clientX - (subtitleRect.left + subtitleRect.width / 2),
      y: event.clientY - (subtitleRect.top + subtitleRect.height / 2),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const stopDragging = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const confirm = () => {
    const preview = previewRef.current;
    const subtitle = subtitleRef.current;
    if (!preview || !subtitle) return;
    const previewRect = preview.getBoundingClientRect();
    const subtitleRect = subtitle.getBoundingClientRect();
    const scaleX = mediaSize.width / previewRect.width;
    const scaleY = mediaSize.height / previewRect.height;

    onConfirm({
      st_show: 1,
      st_font_name: font,
      st_font_size: Math.max(1, Math.round((Number.parseInt(size, 10) || 18) * scaleY)),
      st_primary_color: fontColor,
      st_outline_color: strokeColor,
      st_width: Math.max(1, Math.round(subtitleRect.width * scaleX)),
      st_height: Math.max(1, Math.round(subtitleRect.height * scaleY)),
      st_pos_x: Math.max(0, Math.round((subtitleRect.left - previewRect.left) * scaleX)),
      st_pos_y: Math.max(0, Math.round((subtitleRect.top - previewRect.top) * scaleY)),
    });
  };

  return (
    <div className="ws-subtitle-page">
      <div className="ws-subtitle-workspace">
        <div className="ws-subtitle-preview-col">
          <div ref={previewRef} className="ws-subtitle-preview">
            {selectedVideo?.image ? (
              isVideoUrl(selectedVideo.image) ? (
                <video
                  src={selectedVideo.image}
                  muted
                  playsInline
                  preload="auto"
                  aria-label={selectedVideo.name}
                  onLoadedMetadata={(event) => {
                    setMediaSize({
                      width: event.currentTarget.videoWidth || 720,
                      height: event.currentTarget.videoHeight || 1280,
                    });
                    const duration = event.currentTarget.duration;
                    if (Number.isFinite(duration) && duration > 0) {
                      event.currentTarget.currentTime = Math.min(0.1, duration / 2);
                    }
                  }}
                />
              ) : (
                <img
                  src={selectedVideo.image}
                  alt={selectedVideo.name}
                  onLoad={(event) =>
                    setMediaSize({
                      width: event.currentTarget.naturalWidth || 720,
                      height: event.currentTarget.naturalHeight || 1280,
                    })
                  }
                />
              )
            ) : (
              <img
                src={config.previewUrl}
                alt=""
                onLoad={(event) =>
                  setMediaSize({
                    width: event.currentTarget.naturalWidth || 720,
                    height: event.currentTarget.naturalHeight || 1280,
                  })
                }
              />
            )}
            <span
              ref={subtitleRef}
              className={`ws-subtitle-preview-text${dragging ? ' dragging' : ''}`}
              role="button"
              tabIndex={0}
              aria-label="Drag subtitle to adjust its position"
              onPointerDown={startDragging}
              onPointerMove={moveSubtitle}
              onPointerUp={stopDragging}
              onPointerCancel={stopDragging}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 0.05 : 0.01;
                const offsets: Record<string, { x: number; y: number }> = {
                  ArrowLeft: { x: -step, y: 0 },
                  ArrowRight: { x: step, y: 0 },
                  ArrowUp: { x: 0, y: -step },
                  ArrowDown: { x: 0, y: step },
                };
                const offset = offsets[event.key];
                if (!offset) return;
                event.preventDefault();
                setPosition((current) => ({
                  x: Math.max(0, Math.min(1, current.x + offset.x)),
                  y: Math.max(0, Math.min(1, current.y + offset.y)),
                }));
              }}
              style={{
                color: fontColor,
                fontFamily: font,
                fontSize: `${Number.parseInt(size, 10) || 18}px`,
                WebkitTextStroke: `1px ${strokeColor}`,
                left: `${position.x * 100}%`,
                top: `${position.y * 100}%`,
                right: 'auto',
                bottom: 'auto',
                width: '80%',
                transform: 'translate(-50%, -50%)',
              }}
            >
              {config.sampleText}
            </span>
          </div>
        </div>

        <div className="ws-subtitle-form-col">
          <div className="ws-subtitle-settings">
            <div className="ws-subtitle-setting-row">
              <span className="ws-subtitle-setting-label">Font</span>
              <select
                className="ws-subtitle-select"
                value={font}
                onChange={(event) => setFont(event.target.value)}
              >
                {config.fonts.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="ws-subtitle-setting-row">
              <span className="ws-subtitle-setting-label">Size</span>
              <select
                className="ws-subtitle-select"
                value={size}
                onChange={(event) => setSize(event.target.value)}
              >
                {config.sizes.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <ColorSwatchField label="Font Color" value={fontColor} onChange={setFontColor} />
            <ColorSwatchField label="Stroke" value={strokeColor} onChange={setStrokeColor} />
          </div>

          <p className="ws-subtitle-drag-hint">Drag to adjust position</p>

          <button type="button" className="ws-ev-btn-confirm ws-subtitle-confirm" onClick={confirm}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

export function SubtitleStylePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state ?? {}) as {
    selectedVideo?: SelectedVideo | null;
    returnTo?: string;
  };
  const [persistedVideo] = usePersistentFeatureState<SelectedVideo | null>(
    PARAMETER_SCOPE_CODE,
    'selectedVideo',
    locationState.selectedVideo ?? null,
  );
  const { config, loading, error, refresh } = useSubtitleStyle();

  if (loading || !config) {
    return (
      <div className="ws-subtitle-page">
        <div className="ws-subtitle-workspace">
          <p className="ws-subtitle-drag-hint">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="ws-subtitle-load-warning" role="alert">
          <span>Using default subtitle options because the server configuration failed to load.</span>
          <button type="button" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      )}
      <SubtitleStyleForm
      config={config}
      selectedVideo={locationState.selectedVideo ?? persistedVideo}
      onConfirm={(subtitleProviderParams) =>
        navigate(locationState.returnTo ?? '/digital-human/text-channel', {
          replace: true,
          state: { subtitleProviderParams },
        })
      }
      />
    </>
  );
}
