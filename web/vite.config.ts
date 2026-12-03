import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 前端只调用同源 /api，开发时把请求代理到本地后端。
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
