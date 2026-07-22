import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5323,
      strictPort: true,
      proxy: {
        '/v1': {
          target: env.VITE_DEV_API_PROXY ?? 'http://localhost:5321',
          changeOrigin: true,
        },
      },
    },
  }
})
