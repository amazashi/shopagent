import { http } from 'msw';
import type { PointAccount, PointTransaction } from '@/api/credits';
import { mockStore } from '../data/store';
import { getMockScenario } from '../scenarios';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

export function addTransaction(
  type: string,
  amount: number,
  referenceId?: string,
): PointTransaction {
  const tx: PointTransaction = {
    id: `ptx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    amount,
    balanceAfter: mockStore.points.available,
    createdAt: new Date().toISOString(),
    referenceId,
  };
  mockStore.transactions.unshift(tx);
  return tx;
}

export const creditsHandlers = [
  http.get(`${API_PREFIX}/points/account`, ({ request }) => {
    const scenario = getMockScenario();
    if (scenario === 'insufficient_credits') {
      const account: PointAccount = { available: 0, frozen: mockStore.points.frozen };
      return mockOk(account);
    }

    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    return mockOk({ ...mockStore.points });
  }),

  http.get(`${API_PREFIX}/points/transactions`, ({ request }) => {
    const auth = request.headers.get('Authorization');
    if (!auth) return mockFail('AUTH_EXPIRED', '未登录', 401);

    return mockOk({
      items: mockStore.transactions,
      total: mockStore.transactions.length,
    });
  }),
];
