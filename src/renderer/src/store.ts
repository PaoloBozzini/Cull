import { create } from 'zustand'
import type { DaySummary, PhotoWithFlags } from '@shared/library'
import type { LibraryInfo } from '@shared/ipc'

interface LibraryState {
  library: LibraryInfo | null
  days: DaySummary[]
  selectedDay: string | null
  photos: PhotoWithFlags[]
  loadingPhotos: boolean
  error: string | null

  openLibrary: (root: string) => Promise<void>
  selectDay: (day: string) => Promise<void>
  /** Re-reads days and the current day's photos, e.g. after an import. */
  refresh: () => Promise<void>
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export const useLibrary = create<LibraryState>((set, get) => ({
  library: null,
  days: [],
  selectedDay: null,
  photos: [],
  loadingPhotos: false,
  error: null,

  openLibrary: async (root) => {
    set({ error: null })
    try {
      const library = await window.cull.openLibrary(root)
      set({ library, days: library.days, selectedDay: null, photos: [] })

      const first = library.days[0]
      if (first) await get().selectDay(first.day)
    } catch (cause) {
      set({ error: message(cause) })
    }
  },

  selectDay: async (day) => {
    set({ selectedDay: day, loadingPhotos: true, error: null })
    try {
      const photos = await window.cull.listPhotos(day)
      // A slower earlier request must not overwrite a newer selection.
      if (get().selectedDay === day) set({ photos })
    } catch (cause) {
      set({ error: message(cause) })
    } finally {
      set({ loadingPhotos: false })
    }
  },

  refresh: async () => {
    if (!get().library) return
    try {
      const days = await window.cull.listDays()
      set({ days })

      const day = get().selectedDay ?? days[0]?.day
      if (day) await get().selectDay(day)
    } catch (cause) {
      set({ error: message(cause) })
    }
  }
}))
