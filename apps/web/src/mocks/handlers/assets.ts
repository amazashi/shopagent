import { http } from 'msw';
import type { Asset, CompleteUploadRequest, LibraryAsset, UploadUrlRequest } from '@/api/assets';
import { mockStore, type MockAssetRecord } from '../data/store';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

const PREVIEW_BY_PURPOSE: Record<string, string> = {
  product: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=400&h=400&fit=crop',
  avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&h=600&fit=crop',
  reference: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=400&h=400&fit=crop',
  audio: 'https://images.unsplash.com/photo-1478737270239-2f02ca77fc88?w=400&h=400&fit=crop',
  video: 'https://images.unsplash.com/photo-1565008576549-57569a49371d?w=400&h=600&fit=crop',
};

function createAssetId() {
  return `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function toLibraryAsset(record: MockAssetRecord): LibraryAsset {
  return {
    id: record.id,
    name: record.name ?? record.fileName,
    kind: record.kind ?? 'image',
    purpose: record.purpose,
    previewUrl: record.previewUrl,
    status: record.libraryStatus ?? (record.status === 'ready' ? 'ready' : 'generating'),
    scope: record.scope,
    gradient: record.gradient,
  };
}

export const assetHandlers = [
  http.get(`${API_PREFIX}/assets`, ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const url = new URL(request.url);
    const kind = url.searchParams.get('kind');
    const scope = url.searchParams.get('scope');

    let items = Array.from(mockStore.assets.values()).map(toLibraryAsset);
    if (kind) items = items.filter((item) => item.kind === kind);
    if (scope) items = items.filter((item) => item.scope === scope);

    return mockOk({ items });
  }),

  http.get(`${API_PREFIX}/assets/:assetId`, ({ params, request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const record = mockStore.assets.get(String(params.assetId));
    if (!record) return mockFail('VALIDATION_ERROR', '资产不存在', 404);
    return mockOk(record satisfies Asset);
  }),

  http.delete(`${API_PREFIX}/assets/:assetId`, ({ params, request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const id = String(params.assetId);
    if (!mockStore.assets.has(id)) return mockFail('VALIDATION_ERROR', '资产不存在', 404);
    mockStore.assets.delete(id);
    return mockOk(null);
  }),

  http.post(`${API_PREFIX}/assets/upload-url`, async ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const body = (await request.json()) as UploadUrlRequest;
    const assetId = createAssetId();

    const record: MockAssetRecord = {
      id: assetId,
      fileName: body.fileName,
      purpose: body.purpose,
      mimeType: body.mimeType,
      size: body.size,
      status: 'uploading',
      createdAt: new Date().toISOString(),
    };
    mockStore.assets.set(assetId, record);

    return mockOk({
      assetId,
      uploadUrl: `mock://upload/${assetId}`,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
  }),

  http.post(`${API_PREFIX}/assets/complete`, async ({ request }) => {
    const body = (await request.json()) as CompleteUploadRequest;
    const record = mockStore.assets.get(body.assetId);
    if (!record) return mockFail('VALIDATION_ERROR', '上传记录不存在', 404);

    const ready: MockAssetRecord = {
      ...record,
      status: 'ready',
      previewUrl: PREVIEW_BY_PURPOSE[record.purpose] ?? PREVIEW_BY_PURPOSE.product,
    };
    mockStore.assets.set(record.id, ready);
    return mockOk(ready satisfies Asset);
  }),
];
