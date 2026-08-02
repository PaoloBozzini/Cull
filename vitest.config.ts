import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

/**
 * The modules that encode behaviour inherited from the reference scripts. They
 * are pure, and they carry a coverage floor so a refactor cannot quietly drop
 * a rule the old workflow depended on.
 */
const PLANNING_MODULES = [
  'src/main/import/bucket.ts',
  'src/main/import/destination.ts',
  'src/main/import/pairing.ts',
  'src/main/import/plan.ts',
  'src/main/export/plan.ts'
]

// Only pure logic is tested here — no Electron runtime, no native modules.
export default defineConfig({
  resolve: {
    alias: { '@shared': resolve('src/shared') }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: PLANNING_MODULES,
      reporter: ['text', 'json-summary'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 90,
        statements: 90
      }
    }
  }
})
