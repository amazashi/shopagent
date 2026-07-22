const ACCESS_KEY = 'shopagent_admin_access_token';

export const adminTokenStore = {
  getAccessToken(): string | null {
    return sessionStorage.getItem(ACCESS_KEY) || localStorage.getItem(ACCESS_KEY);
  },
  setAccessToken(token: string, remember = true) {
    sessionStorage.setItem(ACCESS_KEY, token);
    if (remember) localStorage.setItem(ACCESS_KEY, token);
    else localStorage.removeItem(ACCESS_KEY);
  },
  clear() {
    sessionStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(ACCESS_KEY);
  },
};
