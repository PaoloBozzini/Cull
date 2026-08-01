import type { CullApi } from '@shared/ipc'

declare global {
  interface Window {
    cull: CullApi
  }
}

export {}
