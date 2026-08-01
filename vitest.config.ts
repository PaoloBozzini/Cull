import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Only pure logic is tested here — no Electron runtime, no native modules.
export default defineConfig({
  resolve: {
    alias: { '@shared': resolve('src/shared') }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
})
