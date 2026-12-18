import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// # Proxy API requests using only the server's port setting
export default defineConfig(({ mode }) => {
  const serverDir = fileURLToPath(new URL('../server/', import.meta.url))
  const { PORT = '4000' } = loadEnv(mode, serverDir, 'PORT')
  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${PORT}` },
    },
  }
})
