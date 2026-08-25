import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')

  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port: Number(env.VITE_UI_PORT || 5173),
      allowedHosts: ['.trycloudflare.com'],
      proxy: {
        '/api/brd-service': {
          target: env.VITE_BRD_PROXY_TARGET || 'http://localhost:8088',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/brd-service/, ''),
        },
        '/api/collibra-service': {
          target: env.VITE_COLLIBRA_PROXY_TARGET || env.VITE_BRD_PROXY_TARGET || 'http://localhost:8088',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/collibra-service/, ''),
        },
        '/api/orchestrator-service': {
          target: env.VITE_ORCHESTRATOR_PROXY_TARGET || env.VITE_BRD_PROXY_TARGET || 'http://localhost:8088',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/orchestrator-service/, ''),
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  }
})
