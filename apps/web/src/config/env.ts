export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '/v1',
  appVersion: import.meta.env.VITE_APP_VERSION ?? '0.0.0-dev',
  enableMock: import.meta.env.VITE_ENABLE_MOCK === 'true',
  isDev: import.meta.env.DEV,
  isProd: import.meta.env.PROD,
  /** Vite dev-server proxy target when mock is off and apiBaseUrl is relative */
  devApiProxy: import.meta.env.DEV
    ? (import.meta.env.VITE_DEV_API_PROXY ?? 'http://localhost:5321')
    : '',
} as const;
