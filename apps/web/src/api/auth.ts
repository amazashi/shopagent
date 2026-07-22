import { apiGet, apiPost } from '@/shared/http';
import { tokenStore } from '@/shared/auth/token-store';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  invitationCode: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
}

export interface AuthUser {
  id: string;
  email: string;
  roles: string[];
  displayName?: string;
  avatarUrl?: string;
  /** 对外展示的数字 ID，如 287645173 */
  publicId?: string;
  /** 后台开启分享计划后返回 true，前端才显示 Get Share Code / Commission */
  shareProgramEnabled?: boolean;
}

export interface AuthResponse {
  user: AuthUser;
  tokens: AuthTokens;
}

export const authApi = {
  login(payload: LoginRequest) {
    return apiPost<AuthResponse>('/auth/login', payload, { skipAuth: true });
  },

  register(payload: RegisterRequest) {
    return apiPost<AuthResponse>('/auth/register', payload, { skipAuth: true });
  },

  refresh(refreshToken: string) {
    return apiPost<AuthTokens>('/auth/refresh', { refreshToken }, { skipAuth: true, skipRefresh: true });
  },

  logout() {
    return apiPost<void>('/auth/logout');
  },

  me() {
    return apiGet<AuthUser>('/auth/me');
  },

  persistTokens(tokens: AuthTokens, remember = false) {
    tokenStore.setTokens(tokens.accessToken, tokens.refreshToken, remember);
  },

  clearTokens() {
    tokenStore.clear();
  },
};
