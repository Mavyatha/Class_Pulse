import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backend = env.VITE_API_PROXY_TARGET || 'http://localhost:3000'

  return {
    plugins: [react()],
    server: {
      proxy: Object.fromEntries(
        ['/api', '/logout']
          .map((route) => [route, { target: backend, changeOrigin: true }]),
      ),
    },
  }
})
