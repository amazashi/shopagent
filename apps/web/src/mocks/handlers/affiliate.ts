import { http } from 'msw';
import type { AffiliateSummary } from '@/api/affiliate';
import { ensureAffiliateForUser, getAffiliateForUser, getCurrentUser } from '../data/store';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

function requireAuth(request: Request) {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) {
    return mockFail('AUTH_EXPIRED', '未登录', 401);
  }
  const user = getCurrentUser();
  if (!user) return mockFail('AUTH_EXPIRED', '用户不存在', 401);
  return user;
}

export const affiliateHandlers = [
  http.get(`${API_PREFIX}/affiliate/summary`, ({ request }) => {
    const user = requireAuth(request);
    if (user instanceof Response) return user;

    const enabled = !!user.shareProgramEnabled;
    const affiliate = enabled ? getAffiliateForUser(user.id) : null;
    const data: AffiliateSummary = {
      enabled,
      commissionHkd: enabled ? (affiliate?.commissionHkd ?? 0) : 0,
      shareCode: enabled ? affiliate?.shareCode : undefined,
      currency: 'HKD',
    };
    return mockOk(data);
  }),

  http.post(`${API_PREFIX}/affiliate/share-code`, ({ request }) => {
    const user = requireAuth(request);
    if (user instanceof Response) return user;
    if (!user.shareProgramEnabled) {
      return mockFail('FORBIDDEN', '分享功能未开启', 403);
    }
    const affiliate = ensureAffiliateForUser(user.id, user.publicId);
    return mockOk({ shareCode: affiliate.shareCode! });
  }),

  http.post(`${API_PREFIX}/affiliate/withdraw`, ({ request }) => {
    const user = requireAuth(request);
    if (user instanceof Response) return user;
    if (!user.shareProgramEnabled) {
      return mockFail('FORBIDDEN', '分享功能未开启', 403);
    }
    const affiliate = getAffiliateForUser(user.id);
    if (!affiliate || affiliate.commissionHkd <= 0) {
      return mockFail('VALIDATION_ERROR', '暂无可提现佣金', 400);
    }
    affiliate.commissionHkd = 0;
    return mockOk({ requested: true });
  }),
];
