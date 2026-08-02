import { describe, expect, it } from 'vitest'
import { blockerMessage, importBlocker } from './importReadiness'

const ready = { source: '/Volumes/CARD', libraryRoot: '/photos/Norvegia', running: false }

describe('importBlocker', () => {
  it('is clear when both ends are chosen', () => {
    expect(importBlocker(ready)).toBe(null)
  })

  it('names the source when it is missing', () => {
    expect(importBlocker({ ...ready, source: null })).toBe('source')
  })

  it('names the library when it is missing', () => {
    expect(importBlocker({ ...ready, libraryRoot: null })).toBe('library')
  })

  // The library is usually already open, so the missing half is almost always
  // the card; naming that first is the more useful answer.
  it('names the source first when both are missing', () => {
    expect(importBlocker({ source: null, libraryRoot: null, running: false })).toBe('source')
  })

  it('reports a run in progress ahead of anything else', () => {
    expect(importBlocker({ source: null, libraryRoot: null, running: true })).toBe('running')
  })
})

describe('blockerMessage', () => {
  it('says which end to choose', () => {
    expect(blockerMessage('source')).toBe('Choose a folder to import from')
    expect(blockerMessage('library')).toBe('Open a library to import into')
  })

  // The button already says "Importing…"; a second message would be noise.
  it('stays quiet while a run is in progress', () => {
    expect(blockerMessage('running')).toBe(null)
  })

  it('stays quiet when nothing is blocking', () => {
    expect(blockerMessage(null)).toBe(null)
  })

  it('never calls the source a card, since any folder is valid', () => {
    expect(blockerMessage('source')?.toLowerCase()).not.toContain('card')
  })
})
