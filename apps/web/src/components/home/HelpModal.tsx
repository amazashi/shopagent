import { useEffect, useState } from 'react';
import { contentApi, type AnnouncementConfig } from '@/api/content';
import { useI18n } from '../../i18n/context';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
  announcement?: AnnouncementConfig | null;
}

function bodyToParagraphs(body: string): string[] {
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const FALLBACK: AnnouncementConfig = {
  version: 1,
  titleZh: '公告与帮助',
  titleEn: 'Announcements & Help',
  bodyZh:
    '1. 首次登录网站会自动显示本弹窗；有新的公告也会自动显示。\n2. 邀请制注册：需有效邀请码方可创建账号。\n3. 创作任务消耗积分，失败将按规则退还。',
  bodyEn:
    '1. This dialog appears on first visit; new announcements will show automatically.\n2. Invitation-only registration requires a valid invite code.\n3. Tasks consume points; refunds apply on failure per policy.',
  enabled: true,
};

export function HelpModal({ open, onClose, announcement }: HelpModalProps) {
  const { locale } = useI18n();
  const [loaded, setLoaded] = useState<AnnouncementConfig | null>(announcement ?? null);

  useEffect(() => {
    if (announcement) {
      setLoaded(announcement);
      return;
    }
    if (!open) return;

    let cancelled = false;
    void contentApi
      .getAnnouncement()
      .then((data) => {
        if (!cancelled) setLoaded(data);
      })
      .catch(() => {
        if (!cancelled) setLoaded(FALLBACK);
      });

    return () => {
      cancelled = true;
    };
  }, [open, announcement]);

  if (!open) return null;

  const data = loaded ?? FALLBACK;
  const title = locale === 'zh' ? data.titleZh : data.titleEn;
  const paragraphs = bodyToParagraphs(locale === 'zh' ? data.bodyZh : data.bodyEn);

  return (
    <div className="home-modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="home-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="help-modal-title">{title}</h2>
        {paragraphs.map((line, index) => (
          <p key={`${index}-${line.slice(0, 24)}`}>{line}</p>
        ))}
        <div className="home-modal-actions">
          <button type="button" className="home-modal-btn" onClick={onClose}>
            {locale === 'zh' ? '知道了' : 'Got it'}
          </button>
        </div>
      </div>
    </div>
  );
}
