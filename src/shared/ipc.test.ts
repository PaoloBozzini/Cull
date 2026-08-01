import { describe, expect, it } from 'vitest'
import { IpcChannel } from './ipc'

describe('IpcChannel', () => {
  it('namespaces every channel so main-process handlers cannot collide', () => {
    for (const channel of Object.values(IpcChannel)) {
      expect(channel).toMatch(/^[a-z]+:[a-z][a-zA-Z]*$/)
    }
  })
})
