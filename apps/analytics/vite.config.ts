import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import svgr from 'vite-plugin-svgr'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      react(),
      svgr(),
      tailwindcss(),
      {
        name: 'redirect-root',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url === '/') {
              res.writeHead(302, { Location: '/dashboard' })
              res.end()
              return
            }
            next()
          })
        },
      },
    ],
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, './frontend') },
    },
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(env.VITE_API_URL || ''),
      'import.meta.env.VITE_API_KEY': JSON.stringify(env.VITE_API_KEY || ''),
    },
    server: {
      port: 5173,
      proxy: Object.fromEntries(
        ['/api', '/openapi.json'].map((path) => [path, 'http://127.0.0.1:8000'])
      ),
      fs: {
        allow: [
          path.resolve(import.meta.dirname, '../..'), // monorepo root — allows root node_modules
        ],
      },
    },
  }
})
