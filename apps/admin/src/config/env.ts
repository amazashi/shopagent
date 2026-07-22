export const env = {
  appVersion: import.meta.env.VITE_APP_VERSION ?? '0.1.0-dev',
  devApiProxy: import.meta.env.VITE_DEV_API_PROXY ?? 'http://localhost:5321',
  isDev: import.meta.env.DEV,
} as const;
