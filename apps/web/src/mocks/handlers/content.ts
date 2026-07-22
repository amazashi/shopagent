import { http } from 'msw';
import type { GalleryItem } from '@/api/content';
import { mockStore } from '../data/store';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

export const contentHandlers = [
  http.get(`${API_PREFIX}/content/explore`, () => {
    return mockOk({ items: mockStore.exploreItems });
  }),

  http.get(`${API_PREFIX}/content/gallery`, ({ request }) => {
    const url = new URL(request.url);
    const category = url.searchParams.get('category');
    let items = [...mockStore.galleryItems];
    if (category && category !== 'all') {
      items = items.filter((item) => item.category === category);
    }
    return mockOk({ items });
  }),

  http.post(`${API_PREFIX}/content/gallery`, async ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const body = (await request.json()) as { assetId: string; category: 'role' | 'other' };
    const asset = mockStore.assets.get(body.assetId);
    const item: GalleryItem = {
      id: `gallery_${Date.now()}`,
      previewUrl:
        asset?.previewUrl ??
        'https://images.unsplash.com/photo-1452579629754-3b83bfbd4d2a?w=300&h=300&fit=crop',
      category: body.category,
      assetId: body.assetId,
    };
    mockStore.galleryItems.unshift(item);
    return mockOk(item, { status: 201 });
  }),

  http.delete(`${API_PREFIX}/content/gallery/:id`, ({ params }) => {
    const id = String(params.id);
    mockStore.galleryItems = mockStore.galleryItems.filter((item) => item.id !== id);
    return mockOk(null);
  }),

  http.get(`${API_PREFIX}/content/hub`, ({ request }) => {
    const url = new URL(request.url);
    const category = url.searchParams.get('category') as 'video' | 'image' | null;
    let items = [...mockStore.hubFeatures];
    if (category) {
      items = items.filter((item) => item.category === category);
    }
    return mockOk({ items });
  }),

  http.get(`${API_PREFIX}/content/voice-presets`, () => {
    return mockOk({ items: mockStore.voicePresets });
  }),

  http.get(`${API_PREFIX}/content/subtitle-style`, () => {
    if (!mockStore.subtitleStyle) {
      return mockFail('SERVER_ERROR', '字幕样式配置不可用', 500);
    }
    return mockOk(mockStore.subtitleStyle);
  }),

  http.get(`${API_PREFIX}/content/announcement`, () => {
    return mockOk(mockStore.announcement);
  }),
];
