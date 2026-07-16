import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    coverage: {
      provider: 'v8',
      include: [
        'server/lib/**/*.js',
        'server/services/**/*.js',
        'src/lib/**/*.js',
        'src/modules/practice/mine/**/*.js',
        'src/modules/builder/editor/**/*.js',
      ],
      exclude: [
        '**/*.vue',
        '**/__tests__/**',
        '**/node_modules/**',
        '**/*.test.js',
        'server/db/**',
        'server/index.js',
        'server/app.js',
        'server/routes/**',
        'server/services/prompts/**',
        'scripts/**',
        // WebGL/Cesium rendering code — browser-only, fundamentally untestable in jsdom
        'src/modules/builder/editor/map3d/cesiumScene.js',
        // Pure config constants and fetchMapConfig() — browser-only fetch, low value to mock
        'src/modules/builder/editor/map3d/mapConfig.js',
      ],
      reporter: ['text', 'text-summary', 'html', 'lcov'],
      reportsDirectory: './coverage',
      thresholds: {
        statements: 85,
      },
    },
  },
})
