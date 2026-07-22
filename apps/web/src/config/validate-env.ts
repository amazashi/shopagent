import { env } from './env';

/**
 * Runtime env checks. Logs only — no UI. Called once at app bootstrap.
 */
export function validateEnv(): void {
  if (env.isProd && env.enableMock) {
    console.error(
      '[ShopAgent] Production build must not enable MSW. Set VITE_ENABLE_MOCK=false.',
    );
  }

  if (env.isDev && !env.enableMock && env.apiBaseUrl.startsWith('/')) {
    console.info(
      '[ShopAgent] Mock disabled. API requests go to Vite proxy →',
      env.devApiProxy,
    );
  }

  if (!env.apiBaseUrl) {
    console.warn('[ShopAgent] VITE_API_BASE_URL is empty; falling back to /v1.');
  }
}
