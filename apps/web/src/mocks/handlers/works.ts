import { http } from 'msw';
import { mockStore } from '../data/store';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

export const worksHandlers = [
  http.get(`${API_PREFIX}/works`, ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
    const start = (page - 1) * pageSize;
    const items = mockStore.works.slice(start, start + pageSize);

    return mockOk({ items, total: mockStore.works.length });
  }),

  http.get(`${API_PREFIX}/works/:workId`, ({ params, request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    const work = mockStore.works.find((item) => item.id === String(params.workId));
    if (!work) return mockFail('VALIDATION_ERROR', '作品不存在', 404);
    return mockOk(work);
  }),
];
