import { apiGet, apiPost } from '@/shared/http';

export interface AffiliateSummary {
  /** 后台是否开启分享/分销功能 */
  enabled: boolean;
  commissionHkd: number;
  shareCode?: string;
  currency: 'HKD';
}

export const affiliateApi = {
  getSummary() {
    return apiGet<AffiliateSummary>('/affiliate/summary');
  },

  getShareCode() {
    return apiPost<{ shareCode: string }>('/affiliate/share-code');
  },

  requestWithdraw() {
    return apiPost<{ requested: boolean }>('/affiliate/withdraw');
  },
};
