import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import svgr from 'vite-plugin-svgr'
import path from 'path'

export default defineConfig({
  plugins: [react(), svgr()],
  test: {
    globals: true,
    pool: 'threads',
    testTimeout: 20_000, // a busy computer is not a failure
    environment: 'jsdom',
    setupFiles: ['./frontend/test/setup.ts'],
    include: ['frontend/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules/', 'frontend/test/'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './frontend'),
      // Deduplicate React — ensures CodeMirror (inlined) and react-dom use the
      // same React instance even when the worktree has its own node_modules.
      react: path.resolve(import.meta.dirname, '../../node_modules/react'),
      'react-dom': path.resolve(import.meta.dirname, '../../node_modules/react-dom'),
    },
  },
})
