import { http } from 'msw';
import type { AuthResponse, AuthTokens } from '@/api/auth';
import { getCurrentUser, getPublicUser, mockStore, setCurrentUser } from '../data/store';
import { mockDefaults } from '../data/seed';
import { getMockScenario } from '../scenarios';
import { API_PREFIX, mockFail, mockOk } from '../utils/response';

function findUser(email: string) {
  return mockStore.users.find((user) => user.email === email);
}

function tokensFor(): AuthTokens {
  return {
    accessToken: mockStore.accessToken,
    refreshToken: mockStore.refreshToken,
    expiresIn: 3600,
  };
}

function authResponse(userId: string): AuthResponse {
  const user = getPublicUser(userId)!;
  return { user, tokens: tokensFor() };
}

function requireAuth(request: Request) {
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) {
    return mockFail('AUTH_EXPIRED', '未登录', 401);
  }
  const user = getCurrentUser() ?? getPublicUser(mockStore.users[0]?.id ?? '');
  if (!user) {
    return mockFail('AUTH_EXPIRED', '用户不存在', 401);
  }
  return user;
}

export const authHandlers = [
  http.post(`${API_PREFIX}/auth/login`, async ({ request }) => {
    const scenario = getMockScenario();
    if (scenario === 'server_error') {
      return mockFail('SERVER_ERROR', '服务暂时不可用', 500);
    }
    if (scenario === 'rate_limited') {
      return mockFail('RATE_LIMITED', '操作过于频繁，请稍后再试', 429, { retryAfter: 30 });
    }

    const body = (await request.json()) as { email: string; password: string };
    const user = findUser(body.email);

    if (!user || user.password !== body.password) {
      return mockFail('VALIDATION_ERROR', '邮箱或密码错误', 400);
    }

    if (scenario === 'forbidden') {
      return mockFail('AUTH_FORBIDDEN', '当前账号无权限', 403);
    }

    setCurrentUser(user.id);
    mockStore.accessToken = `mock-access-${user.id}`;
    return mockOk(authResponse(user.id));
  }),

  http.post(`${API_PREFIX}/auth/register`, async ({ request }) => {
    const body = (await request.json()) as {
      email: string;
      password: string;
      invitationCode: string;
    };

    if (body.invitationCode !== mockDefaults.invitationCode) {
      return mockFail('INVITATION_REQUIRED', '邀请码无效', 400);
    }

    if (findUser(body.email)) {
      return mockFail('VALIDATION_ERROR', '该邮箱已注册', 409);
    }

    const user = {
      id: `u_${Date.now()}`,
      email: body.email,
      password: body.password,
      roles: ['user'] as string[],
      invitationCode: body.invitationCode,
      shareProgramEnabled: false,
    };
    mockStore.users.push(user);
    setCurrentUser(user.id);
    mockStore.accessToken = `mock-access-${user.id}`;

    return mockOk(authResponse(user.id), { status: 201 });
  }),

  http.post(`${API_PREFIX}/auth/refresh`, async ({ request }) => {
    const scenario = getMockScenario();
    if (scenario === 'token_expired') {
      return mockFail('AUTH_EXPIRED', '登录已过期', 401);
    }

    const body = (await request.json()) as { refreshToken?: string };
    if (!body.refreshToken && !mockStore.refreshToken) {
      return mockFail('AUTH_EXPIRED', 'Refresh token 无效', 401);
    }

    mockStore.accessToken = `mock-refreshed-${Date.now()}`;
    const data: AuthTokens = {
      accessToken: mockStore.accessToken,
      refreshToken: mockStore.refreshToken,
      expiresIn: 3600,
    };
    return mockOk(data);
  }),

  http.post(`${API_PREFIX}/auth/logout`, () => {
    mockStore.accessToken = 'mock-access-token';
    mockStore.currentUserId = null;
    return mockOk(null);
  }),

  http.get(`${API_PREFIX}/auth/me`, ({ request }) => {
    const scenario = getMockScenario();
    if (scenario === 'token_expired') {
      return mockFail('AUTH_EXPIRED', '登录已过期', 401);
    }

    const user = requireAuth(request);
    if (user instanceof Response) return user;
    return mockOk(user);
  }),

  http.post(`${API_PREFIX}/auth/forgot-password`, async ({ request }) => {
    const body = (await request.json()) as { email?: string };
    if (!body.email?.trim()) {
      return mockFail('VALIDATION_ERROR', '请输入邮箱', 400);
    }
    return mockOk({ sent: true });
  }),

  http.post(`${API_PREFIX}/auth/reset-password`, async ({ request }) => {
    const body = (await request.json()) as { token?: string; password?: string };
    if (!body.token || !body.password) {
      return mockFail('VALIDATION_ERROR', '重置链接无效或密码为空', 400);
    }
    if (body.password.length < 6) {
      return mockFail('VALIDATION_ERROR', '密码至少 6 位', 400);
    }
    return mockOk({ reset: true });
  }),
];
