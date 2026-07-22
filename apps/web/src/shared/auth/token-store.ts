const ACCESS_TOKEN_KEY = 'shopagent_access_token';
const REFRESH_TOKEN_KEY = 'shopagent_refresh_token';

let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;

export const tokenStore = {
  getAccessToken(): string | null {
    if (memoryAccessToken) return memoryAccessToken;
    try {
      return (
        sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? localStorage.getItem(ACCESS_TOKEN_KEY)
      );
    } catch {
      return null;
    }
  },

  getRefreshToken(): string | null {
    if (memoryRefreshToken) return memoryRefreshToken;
    try {
      return (
        sessionStorage.getItem(REFRESH_TOKEN_KEY) ?? localStorage.getItem(REFRESH_TOKEN_KEY)
      );
    } catch {
      return null;
    }
  },

  setTokens(accessToken: string | null, refreshToken?: string | null, remember = false) {
    memoryAccessToken = accessToken;
    memoryRefreshToken = refreshToken ?? null;

    try {
      const primary = remember ? localStorage : sessionStorage;
      const secondary = remember ? sessionStorage : localStorage;

      secondary.removeItem(ACCESS_TOKEN_KEY);
      secondary.removeItem(REFRESH_TOKEN_KEY);

      if (accessToken) primary.setItem(ACCESS_TOKEN_KEY, accessToken);
      else primary.removeItem(ACCESS_TOKEN_KEY);

      if (refreshToken) primary.setItem(REFRESH_TOKEN_KEY, refreshToken);
      else primary.removeItem(REFRESH_TOKEN_KEY);
    } catch {
      // ignore quota / privacy mode
    }
  },

  clear() {
    memoryAccessToken = null;
    memoryRefreshToken = null;
    try {
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      sessionStorage.removeItem(REFRESH_TOKEN_KEY);
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch {
      // ignore
    }
  },
};
