import { Maximize2, Play, X } from 'lucide-react';
import { useI18n } from '../../i18n/context';
import { useExploreFeed } from '@/hooks/useExploreFeed';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function ExploreHubView() {
  const { locale } = useI18n();
  const { items, loading, error } = useExploreFeed();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [fullscreenId, setFullscreenId] = useState<string | null>(null);
  const videoRefs = useRef(new Map<string, HTMLVideoElement>());
  const fullscreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const fullscreenStartTime = useRef(0);

  function pauseOtherVideos(nextId: string) {
    videoRefs.current.forEach((video, id) => {
      if (id !== nextId && !video.paused) video.pause();
    });
  }

  function playVideo(id: string) {
    pauseOtherVideos(id);
    setPlayingId(id);
    const video = videoRefs.current.get(id);
    if (video) {
      void video.play().catch(() => setPlayingId(null));
    }
  }

  function handleVideoPlaying(id: string) {
    pauseOtherVideos(id);
    setPlayingId(id);
  }

  function fullscreenVideo(id: string) {
    const video = videoRefs.current.get(id);
    if (!video) return;
    pauseOtherVideos(id);
    setPlayingId(id);
    fullscreenStartTime.current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    video.pause();
    setFullscreenId(id);
  }

  function closeFullscreen() {
    if (fullscreenId) {
      const cardVideo = videoRefs.current.get(fullscreenId);
      const fullscreenVideo = fullscreenVideoRef.current;
      if (cardVideo && fullscreenVideo && Number.isFinite(fullscreenVideo.currentTime)) {
        cardVideo.currentTime = fullscreenVideo.currentTime;
      }
    }
    fullscreenVideoRef.current?.pause();
    setFullscreenId(null);
  }

  useEffect(() => {
    if (!fullscreenId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeFullscreen();
    };
    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [fullscreenId]);

  const fullscreenItem = fullscreenId
    ? items.find((item) => item.id === fullscreenId)
    : undefined;

  return (
    <div className="ws-explore">
      <h1 className="ws-explore-title">
        {locale === 'zh' ? 'Explore' : 'Explore'}
      </h1>

      <div className="ws-explore-scroll">
        <div className="ws-explore-masonry">
          {loading && items.length === 0 ? (
            <p className="ws-explore-loading">{locale === 'zh' ? '加载中…' : 'Loading…'}</p>
          ) : null}
          {!loading && error ? (
            <p className="ws-explore-loading">{locale === 'zh' ? 'Explore 暂时无法加载' : 'Explore is temporarily unavailable'}</p>
          ) : null}
          {!loading && !error && items.length === 0 ? (
            <p className="ws-explore-loading">{locale === 'zh' ? '暂无展示样片' : 'No samples yet'}</p>
          ) : null}
          {items.map((item) => (
            <article key={item.id} className="ws-explore-item">
              {item.mediaType === 'video' ? (
                <video
                  ref={(node) => {
                    if (node) videoRefs.current.set(item.id, node);
                    else videoRefs.current.delete(item.id);
                  }}
                  src={item.previewUrl}
                  poster={item.coverUrl}
                  controls={playingId === item.id}
                  playsInline
                  preload="metadata"
                  aria-label={item.title ?? ''}
                  onPlay={() => handleVideoPlaying(item.id)}
                  onEnded={() => setPlayingId((current) => current === item.id ? null : current)}
                />
              ) : (
                <img src={item.previewUrl} alt={item.title ?? ''} loading="lazy" />
              )}
              {item.mediaType === 'video' && playingId !== item.id ? (
                <button type="button" className="ws-explore-play" aria-label={locale === 'zh' ? '播放视频' : 'Play video'} onClick={() => playVideo(item.id)}>
                  <Play size={14} fill="currentColor" />
                </button>
              ) : null}
              {item.mediaType === 'video' ? (
                <button
                  type="button"
                  className="ws-explore-fullscreen"
                  aria-label={locale === 'zh' ? '全屏播放' : 'Play fullscreen'}
                  onClick={() => fullscreenVideo(item.id)}
                >
                  <Maximize2 size={14} />
                </button>
              ) : null}
            </article>
          ))}
        </div>
      </div>
      {fullscreenItem
        ? createPortal(
            <div className="ws-explore-video-overlay" role="dialog" aria-modal="true" aria-label={fullscreenItem.title ?? 'Video'} onClick={closeFullscreen}>
              <button type="button" className="ws-explore-video-overlay-close" aria-label={locale === 'zh' ? '退出全屏' : 'Exit fullscreen'} onClick={closeFullscreen}>
                <X size={22} />
              </button>
              <video
                ref={fullscreenVideoRef}
                src={fullscreenItem.previewUrl}
                poster={fullscreenItem.coverUrl}
                controls
                autoPlay
                playsInline
                onLoadedMetadata={(event) => {
                  event.currentTarget.currentTime = fullscreenStartTime.current;
                }}
                onClick={(event) => event.stopPropagation()}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
