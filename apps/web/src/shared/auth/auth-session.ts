import { tokenStore } from './token-store';

type RefreshHandler = () => Promise<string | null>;

let refreshHandler: RefreshHandler | null = null;
let refreshPromise: Promise<string | null> | null = null;

export const authSession = {
  setRefreshHandler(handler: RefreshHandler) {
    refreshHandler = handler;
  },

  async refreshAccessToken(): Promise<string | null> {
    if (!refreshHandler) return null;
    if (!refreshPromise) {
      refreshPromise = refreshHandler().finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  },

  clear() {
    tokenStore.clear();
  },

  onAuthExpired() {
    authSession.clear();
    const redirect = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.assign(`/login?redirect=${redirect}`);
  },
};
