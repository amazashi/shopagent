import { apiGet } from '@/shared/http';

export interface PointAccount {
  available: number;
  frozen: number;
}

export interface PointTransaction {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  createdAt: string;
  referenceId?: string;
  /** Consume 表：E-commerce / Digital human / top-up / Free mode */
  category?: string;
  /** Consume 表：Clone / Video / Translate / Image-video 等 */
  function?: string;
  /** Consume 表：success / fail */
  status?: 'success' | 'fail';
}

export const creditsApi = {
  getAccount() {
    return apiGet<PointAccount>('/points/account');
  },

  listTransactions(params?: { page?: number; pageSize?: number }) {
    return apiGet<{ items: PointTransaction[]; total: number }>('/points/transactions', { params });
  },
};
