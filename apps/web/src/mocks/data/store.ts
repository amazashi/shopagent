import type { Asset } from '@/api/assets';
import type { ExploreItem, GalleryItem, HubFeature, SubtitleStyleConfig, VoicePreset, AnnouncementConfig } from '@/api/content';
import type { AuthUser } from '@/api/auth';
import type { PointAccount, PointTransaction } from '@/api/credits';
import type { PaymentOrder } from '@/api/payment';
import type { GenerationTask, ModelCapability, Quote } from '@/types/domain';

export type PaymentOrderRecord = PaymentOrder & { credited?: boolean };

export interface MockUser extends AuthUser {
  password: string;
  invitationCode?: string;
}

export interface MockAffiliateState {
  commissionHkd: number;
  shareCode?: string;
}

export interface MockTaskRecord extends GenerationTask {
  pollCount: number;
  featureCode: string;
  modelCode: string;
}

export interface MockAssetRecord extends Asset {
  fileName: string;
  purpose: string;
  createdAt: string;
  name?: string;
  kind?: 'avatar' | 'voice' | 'image' | 'video' | 'audio';
  scope?: 'public' | 'mine';
  gradient?: string;
  libraryStatus?: 'generating' | 'ready' | 'failed';
}

export interface MockQuoteRecord extends Quote {
  featureCode: string;
  modelCode: string;
  used: boolean;
}

export interface MockWorkRecord {
  id: string;
  taskId: string;
  type: string;
  previewUrl: string;
  createdAt: string;
}

export const mockStore = {
  users: [] as MockUser[],
  currentUserId: null as string | null,
  accessToken: 'mock-access-token',
  refreshToken: 'mock-refresh-token',
  points: { available: 300, frozen: 0 } as PointAccount,
  transactions: [] as PointTransaction[],
  tasks: new Map<string, MockTaskRecord>(),
  assets: new Map<string, MockAssetRecord>(),
  quotes: new Map<string, MockQuoteRecord>(),
  idempotencyKeys: new Map<string, string>(),
  paymentOrders: new Map<string, PaymentOrderRecord>(),
  paymentIdempotencyKeys: new Map<string, string>(),
  works: [] as MockWorkRecord[],
  models: [] as ModelCapability[],
  exploreItems: [] as ExploreItem[],
  galleryItems: [] as GalleryItem[],
  hubFeatures: [] as HubFeature[],
  voicePresets: [] as VoicePreset[],
  subtitleStyle: null as SubtitleStyleConfig | null,
  announcement: {
    version: 1,
    titleZh: '公告与帮助',
    titleEn: 'Announcements & Help',
    bodyZh:
      '1. 首次登录网站会自动显示本弹窗；有新的公告也会自动显示。\n2. 邀请制注册：需有效邀请码方可创建账号。\n3. 创作任务消耗积分，失败将按规则退还。',
    bodyEn:
      '1. This dialog appears on first visit; new announcements will show automatically.\n2. Invitation-only registration requires a valid invite code.\n3. Tasks consume points; refunds apply on failure per policy.',
    enabled: true,
  } as AnnouncementConfig,
  /** 按用户 ID 存储分销数据；仅 shareProgramEnabled=true 的用户有记录 */
  affiliateByUserId: new Map<string, MockAffiliateState>(),
};

export function getPublicUser(userId: string) {
  const user = mockStore.users.find((item) => item.id === userId);
  if (!user) return null;
  const { password: _pw, invitationCode: _ic, ...publicUser } = user;
  return publicUser;
}

export function setCurrentUser(userId: string) {
  mockStore.currentUserId = userId;
}

export function getCurrentUser() {
  if (!mockStore.currentUserId) return null;
  return getPublicUser(mockStore.currentUserId);
}

export function resetMockStore() {
  mockStore.users = [];
  mockStore.currentUserId = null;
  mockStore.accessToken = 'mock-access-token';
  mockStore.refreshToken = 'mock-refresh-token';
  mockStore.points = { available: 300, frozen: 0 };
  mockStore.transactions = [];
  mockStore.tasks.clear();
  mockStore.assets.clear();
  mockStore.quotes.clear();
  mockStore.idempotencyKeys.clear();
  mockStore.paymentOrders.clear();
  mockStore.paymentIdempotencyKeys.clear();
  mockStore.works = [];
  mockStore.exploreItems = [];
  mockStore.galleryItems = [];
  mockStore.hubFeatures = [];
  mockStore.voicePresets = [];
  mockStore.subtitleStyle = null;
  mockStore.affiliateByUserId.clear();
}

export function getAffiliateForUser(userId: string): MockAffiliateState | null {
  return mockStore.affiliateByUserId.get(userId) ?? null;
}

export function ensureAffiliateForUser(userId: string, publicId?: string): MockAffiliateState {
  const existing = mockStore.affiliateByUserId.get(userId);
  if (existing) return existing;
  const created: MockAffiliateState = {
    commissionHkd: 0,
    shareCode: `SHOP-${publicId ?? userId.slice(-6).toUpperCase()}`,
  };
  mockStore.affiliateByUserId.set(userId, created);
  return created;
}
