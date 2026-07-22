import { adminDelete, adminGet, adminPost, adminPatch } from '@/shared/http/client';

export interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  role: string;
}

export interface LoginResult {
  accessToken: string;
  admin: AdminUser;
}

export const authApi = {
  login(email: string, password: string) {
    return adminPost<LoginResult>('/admin/auth/login', { email, password });
  },
  me() {
    return adminGet<AdminUser>('/admin/me');
  },
};

export interface UserRow {
  id: string;
  publicId: string;
  email: string;
  nickname: string | null;
  status: string;
  shareProgramEnabled: boolean;
  availablePoints: number;
  frozenPoints: number;
  totalRechargePoints: number;
  totalConsumedPoints: number;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  recentTransactions?: Array<{
    id: string;
    type: string;
    changeAvailable: number;
    balanceAvailable: number;
    remark: string | null;
    createdAt: string;
  }>;
}

export const usersApi = {
  list(params?: Record<string, string | number | undefined>) {
    return adminGet<{ items: UserRow[]; total: number; page: number; pageSize: number }>(
      '/admin/users',
      { params },
    );
  },
  get(userId: string) {
    return adminGet<UserRow>(`/admin/users/${userId}`);
  },
  update(userId: string, body: Partial<UserRow>) {
    return adminPatch<UserRow>(`/admin/users/${userId}`, body);
  },
};

export const pointsApi = {
  grant(body: { userId?: string; email?: string; points: number; remark: string }) {
    return adminPost<{
      userId: string;
      available: number;
      frozen: number;
      appliedDelta: number;
      transactionId: string;
      replayed: boolean;
    }>('/admin/points/grant', body);
  },
  deduct(body: { userId?: string; email?: string; points: number; remark: string }) {
    return adminPost<{
      userId: string;
      available: number;
      frozen: number;
      appliedDelta: number;
      transactionId: string;
      replayed: boolean;
    }>('/admin/points/deduct', body);
  },
};

export interface TaskRow {
  id: string;
  taskNo: string;
  userId: string;
  userEmail: string | null;
  featureCode: string | null;
  modelCode: string | null;
  status: string;
  settlementStatus: string;
  progress: number;
  estimatedPoints: number;
  frozenPoints: number;
  consumedPoints: number;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export const tasksApi = {
  list(params?: Record<string, string | number | undefined>) {
    return adminGet<{ items: TaskRow[]; total: number }>('/admin/tasks', { params });
  },
  get(taskId: string) {
    return adminGet<TaskRow & { inputData?: unknown; outputData?: unknown }>(
      `/admin/tasks/${taskId}`,
    );
  },
};

export interface ModelRow {
  modelCode: string;
  displayName: string;
  provider: string;
  modelType: string;
  status: string;
  nsfwAllowed: boolean;
  capabilityCount: number;
  pricingRuleCount: number;
}

export const modelsApi = {
  list() {
    return adminGet<{ items: ModelRow[] }>('/admin/models');
  },
  get(modelCode: string) {
    return adminGet<{
      modelCode: string;
      displayName: string;
      provider: string;
      status: string;
      pricingRules: Array<{
        id: string;
        capability: string | null;
        basePoints: number;
        status: string;
        priority: number;
      }>;
      featurePricing: Array<{
        featureCode: string;
        featureNameZh: string;
        featureNameEn: string;
        stageCode: string;
        points: number;
        overridden: boolean;
      }>;
    }>(`/admin/models/${modelCode}`);
  },
  update(modelCode: string, body: { status?: string; displayName?: string; nsfwAllowed?: boolean }) {
    return adminPatch(`/admin/models/${modelCode}`, body);
  },
  updatePricing(ruleId: string, body: { basePoints?: number; status?: string; priority?: number }) {
    return adminPatch(`/admin/models/pricing-rules/${ruleId}`, body);
  },
  updateFeaturePricing(modelCode: string, featureCode: string, points: number) {
    return adminPatch(`/admin/models/${modelCode}/feature-pricing/${featureCode}`, {
      points,
    });
  },
};

export const invitationsApi = {
  list(params?: Record<string, string | number | undefined>) {
    return adminGet<{
      items: Array<{
        id: string;
        code: string;
        codeType: string;
        maxUses: number;
        usedCount: number;
        status: string;
        expiresAt: string | null;
        campaignName: string | null;
        createdAt: string;
      }>;
      total: number;
    }>('/admin/invitation-codes', { params });
  },
  create(body: { code?: string; maxUses?: number; codeType?: string; campaignName?: string }) {
    return adminPost('/admin/invitation-codes', body);
  },
  update(id: string, body: { status?: string; maxUses?: number }) {
    return adminPatch(`/admin/invitation-codes/${id}`, body);
  },
};

export interface AnnouncementConfig {
  version: number;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  enabled: boolean;
}

export const announcementApi = {
  get() {
    return adminGet<AnnouncementConfig>('/admin/announcement');
  },
  update(body: {
    titleZh: string;
    titleEn: string;
    bodyZh: string;
    bodyEn: string;
    enabled?: boolean;
    bumpVersion?: boolean;
  }) {
    return adminPatch<AnnouncementConfig>('/admin/announcement', body);
  },
};

export interface ExploreWorkRow {
  id: string;
  title: string;
  mediaType: 'image' | 'video';
  previewUrl: string;
  coverUrl?: string;
  selected: boolean;
  sourceType: 'work' | 'upload';
  canDelete: boolean;
  createdAt: string;
}

export const exploreApi = {
  list(params?: Record<string, string | number | boolean | undefined>) {
    return adminGet<{
      items: ExploreWorkRow[];
      total: number;
      page: number;
      pageSize: number;
    }>('/admin/explore', { params });
  },
  update(workId: string, selected: boolean) {
    return adminPatch<ExploreWorkRow>(`/admin/explore/${workId}`, { selected });
  },
  createUpload(body: { fileName: string; mimeType: string; size: number; title?: string }) {
    return adminPost<{
      id: string;
      uploadUrl: string;
      headers?: Record<string, string>;
      expiresAt: string;
    }>('/admin/explore/upload-url', body);
  },
  completeUpload(uploadId: string) {
    return adminPost<ExploreWorkRow>(`/admin/explore/uploads/${uploadId}/complete`, {});
  },
  deleteUpload(uploadId: string) {
    return adminDelete<void>(`/admin/explore/uploads/${uploadId}`);
  },
};

export interface ProviderMetricsResult {
  window: { hours: number; from: string; to: string };
  totals: {
    calls: number;
    succeeded: number;
    failed: number;
    terminalCalls: number;
    nonTerminalResponses: number;
    successRate: number | null;
    avgLatencyMs: number | null;
    p95LatencyMs: number | null;
    p99LatencyMs: number | null;
    latencySampleSize: number;
    latencySampleLimit: number;
  };
  alerts: {
    status: 'healthy' | 'warning' | 'critical';
    activeCount: number;
    alerts: Array<{
      code: string;
      severity: 'warning' | 'critical';
      value: number;
      threshold: number;
      message: string;
    }>;
    signals: {
      terminalCalls: number;
      failedCalls: number;
      failureRate: number | null;
      transientRate: number | null;
      transientErrors: number;
      httpAttempts: number;
      distributedDegradedCalls: number;
    };
    thresholds: Record<string, number>;
  };
  byProviderOperation: Array<{
    provider: string;
    operation: string;
    calls: number;
    succeeded: number;
    failed: number;
    terminalCalls: number;
    successRate: number | null;
    avgLatencyMs: number | null;
    maxLatencyMs: number | null;
  }>;
  recentFailures: Array<{
    id: string;
    taskStepId: string;
    provider: string;
    operation: string;
    requestId: string | null;
    providerTaskId: string | null;
    attemptNo: number;
    status: string;
    latencyMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

export const opsApi = {
  summary() {
    return adminGet<{
      usersTotal: number;
      tasksToday: number;
      tasksFailed24h: number;
      pointsGrantOpsToday: number;
    }>('/admin/stats/summary');
  },
  auditLogs(params?: Record<string, string | number | undefined>) {
    return adminGet<{
      items: Array<{
        id: string;
        adminUserId: string;
        module: string;
        action: string;
        reason: string | null;
        createdAt: string;
      }>;
      total: number;
    }>('/admin/audit-logs', { params });
  },
  pointTransactions(params?: Record<string, string | number | undefined>) {
    return adminGet<{
      items: Array<{
        id: string;
        userId: string;
        type: string;
        changeAvailable: number;
        balanceAvailable: number;
        remark: string | null;
        createdAt: string;
      }>;
      total: number;
    }>('/admin/point-transactions', { params });
  },
  providerMetrics(params?: Record<string, string | number | undefined>) {
    return adminGet<ProviderMetricsResult>('/admin/provider-metrics', { params });
  },
};
