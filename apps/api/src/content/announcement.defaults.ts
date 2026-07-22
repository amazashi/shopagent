export const ANNOUNCEMENT_CONFIG_KEY = 'site_announcement';

export type AnnouncementConfig = {
  version: number;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  enabled: boolean;
};

export const DEFAULT_ANNOUNCEMENT: AnnouncementConfig = {
  version: 1,
  titleZh: '公告与帮助',
  titleEn: 'Announcements & Help',
  bodyZh:
    '1. 首次登录网站会自动显示本弹窗；有新的公告也会自动显示。\n2. 邀请制注册：需有效邀请码方可创建账号。\n3. 创作任务消耗积分，失败将按规则退还。',
  bodyEn:
    '1. This dialog appears on first visit; new announcements will show automatically.\n2. Invitation-only registration requires a valid invite code.\n3. Tasks consume points; refunds apply on failure per policy.',
  enabled: true,
};

export function normalizeAnnouncement(raw: unknown): AnnouncementConfig {
  const base = { ...DEFAULT_ANNOUNCEMENT };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const obj = raw as Record<string, unknown>;
  const version =
    typeof obj.version === 'number' && Number.isFinite(obj.version)
      ? Math.max(1, Math.floor(obj.version))
      : base.version;

  return {
    version,
    titleZh: typeof obj.titleZh === 'string' && obj.titleZh.trim() ? obj.titleZh : base.titleZh,
    titleEn: typeof obj.titleEn === 'string' && obj.titleEn.trim() ? obj.titleEn : base.titleEn,
    bodyZh: typeof obj.bodyZh === 'string' && obj.bodyZh.trim() ? obj.bodyZh : base.bodyZh,
    bodyEn: typeof obj.bodyEn === 'string' && obj.bodyEn.trim() ? obj.bodyEn : base.bodyEn,
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : base.enabled,
  };
}
