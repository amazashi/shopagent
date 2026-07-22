import { http } from 'msw';
import { resetMockStore } from '../data/store';
import { seedMockStore } from '../data/seed';
import { API_PREFIX, mockOk } from '../utils/response';

export const devHandlers = [
  http.post(`${API_PREFIX}/dev/reset`, () => {
    resetMockStore();
    seedMockStore();
    return mockOk({ ok: true });
  }),
];
