import { create } from 'zustand'
import type {
  ColorLabel,
  DaySummary,
  FlagPatch,
  PhotoFilter,
  PhotoWithFlags
} from '@shared/library'
import type { LibraryInfo } from '@shared/ipc'
import type { ExportPlan, ExportSummary } from '@shared/export'
import type { RescanSummary } from '@shared/rescan'

export type Zoom = 'fit' | number

/** Past 4:1 the JPEG is mush, so there is nothing left to judge. */
const MAX_ZOOM = 4
const ZOOM_STEP = 1.25

/**
 * Zooming out never goes past the fitted size, and lands back on `fit` rather
 * than on a number that happens to equal it, so the label stays honest.
 */
export function clampZoom(scale: number, fitScale: number): Zoom {
  if (scale <= fitScale) return 'fit'
  return Math.min(scale, MAX_ZOOM)
}

interface LibraryState {
  library: LibraryInfo | null
  days: DaySummary[]
  selectedDay: string | null
  photos: PhotoWithFlags[]
  /** Survives day switches: narrowing to picks is a mode, not a per-day choice. */
  filter: PhotoFilter
  /** Index into `photos`; -1 when the day is empty. */
  focused: number
  view: 'grid' | 'loupe'
  /** Index of the pinned photo while comparing, or null when not comparing. */
  compareWith: number | null
  /** Which side of a compare the keys act on. */
  activeSide: 'a' | 'b'
  showExif: boolean
  showHistogram: boolean
  showHints: boolean

  /** Results of the library-wide actions, shown in the status strip. */
  rescanSummary: RescanSummary | null
  exportPlan: ExportPlan | null
  exportSummary: ExportSummary | null
  /** A library-wide action is running; the triggers disable while it is. */
  busy: boolean
  /** Fit the window, or a scale where 1 is one image pixel per device pixel. */
  zoom: Zoom
  /** What `fit` works out to for the photo on screen; the loupe measures it. */
  fitScale: number
  loadingPhotos: boolean
  error: string | null

  openLibrary: (root: string) => Promise<void>
  selectDay: (day: string) => Promise<void>
  setFilter: (filter: PhotoFilter) => Promise<void>
  refresh: () => Promise<void>
  rescan: () => Promise<void>
  planExport: () => Promise<void>
  runExport: () => Promise<void>
  dismissStatus: () => void

  focus: (index: number) => void
  moveFocus: (delta: number) => void
  toggleView: () => void
  exitLoupe: () => void
  toggleZoom: () => void
  setZoom: (zoom: Zoom) => void
  setFitScale: (scale: number) => void
  zoomStep: (direction: 1 | -1) => void
  toggleCompare: () => void
  toggleExif: () => void
  toggleHistogram: () => void
  toggleHints: () => void
  swapSide: () => void
  /** Sets a colour, or clears it when it is already that colour. */
  applyColor: (color: ColorLabel) => Promise<void>
  /** Applies a flag change to the focused photo. */
  applyFlags: (patch: FlagPatch) => Promise<void>
}

/**
 * Overlay toggles are view preferences, not library data, so they live in
 * localStorage rather than in the library's database — they should follow the
 * person, not the folder.
 */
function readPreference(key: string, fallback = false): boolean {
  try {
    const stored = window.localStorage.getItem(key)
    return stored === null ? fallback : stored === 'true'
  } catch {
    return fallback
  }
}

function writePreference(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // A blocked storage API is not worth failing a keystroke over.
  }
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function clamp(index: number, length: number): number {
  if (length === 0) return -1
  return Math.max(0, Math.min(length - 1, index))
}

/** Keeps the sidebar's pick count in step without another round trip. */
function adjustPicks(days: DaySummary[], day: string, delta: number): DaySummary[] {
  if (delta === 0) return days
  return days.map((entry) => (entry.day === day ? { ...entry, picks: entry.picks + delta } : entry))
}

type Set = (partial: Partial<LibraryState>) => void
type Get = () => LibraryState

/**
 * Shared by selectDay, setFilter and refresh — all three load the same query
 * and all three can be raced by a faster later one.
 */
async function load(set: Set, get: Get, day: string, filter: PhotoFilter): Promise<void> {
  set({ loadingPhotos: true, error: null })
  try {
    const photos = await window.cull.listPhotos(day, filter)
    // Discard a slow response whose day or filter has since been replaced.
    if (get().selectedDay === day && get().filter === filter) {
      // The pinned compare index refers to the old list, so drop it.
      set({ photos, focused: photos.length > 0 ? 0 : -1, compareWith: null, activeSide: 'b' })
    }
  } catch (cause) {
    set({ error: message(cause) })
  } finally {
    set({ loadingPhotos: false })
  }
}

export const useLibrary = create<LibraryState>((set, get) => ({
  library: null,
  days: [],
  selectedDay: null,
  photos: [],
  filter: { kind: 'all' },
  focused: -1,
  view: 'grid',
  zoom: 'fit',
  fitScale: 1,
  compareWith: null,
  activeSide: 'b',
  showExif: readPreference('cull.showExif'),
  showHistogram: readPreference('cull.showHistogram'),
  // On by default: hints are for the first week, so they have to be there
  // before anyone knows a key exists to turn them off.
  showHints: readPreference('cull.showHints', true),
  rescanSummary: null,
  exportPlan: null,
  exportSummary: null,
  busy: false,
  loadingPhotos: false,
  error: null,

  openLibrary: async (root) => {
    set({ error: null })
    try {
      const library = await window.cull.openLibrary(root)
      // A fresh library starts unfiltered, so an empty grid is never a leftover
      // filter from the last one.
      set({
        library,
        days: library.days,
        selectedDay: null,
        photos: [],
        filter: { kind: 'all' },
        focused: -1,
        rescanSummary: null,
        exportPlan: null,
        exportSummary: null
      })

      const first = library.days[0]
      if (first) await get().selectDay(first.day)
    } catch (cause) {
      set({ error: message(cause) })
    }
  },

  selectDay: async (day) => {
    set({ selectedDay: day, loadingPhotos: true, error: null })
    await load(set, get, day, get().filter)
  },

  setFilter: async (filter) => {
    set({ filter })
    const day = get().selectedDay
    if (day) await load(set, get, day, filter)
  },

  refresh: async () => {
    if (!get().library) return
    try {
      const days = await window.cull.listDays()
      set({ days })

      const day = get().selectedDay ?? days[0]?.day
      if (day) {
        set({ selectedDay: day })
        await load(set, get, day, get().filter)
      }
    } catch (cause) {
      set({ error: message(cause) })
    }
  },

  rescan: async () => {
    if (!get().library) return
    set({ busy: true, error: null, exportPlan: null, exportSummary: null })
    try {
      const rescanSummary = await window.cull.rescanLibrary()
      set({ rescanSummary })
      await get().refresh()
    } catch (cause) {
      set({ error: message(cause) })
    } finally {
      set({ busy: false })
    }
  },

  planExport: async () => {
    if (!get().library) return
    set({ busy: true, error: null, rescanSummary: null, exportSummary: null })
    try {
      set({ exportPlan: await window.cull.planExport() })
    } catch (cause) {
      set({ error: message(cause) })
    } finally {
      set({ busy: false })
    }
  },

  runExport: async () => {
    if (!get().library) return
    set({ busy: true, error: null })
    try {
      const exportSummary = await window.cull.runExport('copy')
      // null means a move was not confirmed.
      if (exportSummary) set({ exportSummary, exportPlan: null })
    } catch (cause) {
      set({ error: message(cause) })
    } finally {
      set({ busy: false })
    }
  },

  dismissStatus: () =>
    set({ rescanSummary: null, exportPlan: null, exportSummary: null, error: null }),

  focus: (index) => set({ focused: clamp(index, get().photos.length) }),

  // Leaving the loupe resets the zoom, so the next photo opens fitted rather
  // than parked wherever the last pan left it.
  toggleView: () => set(get().view === 'loupe' ? { view: 'grid', zoom: 'fit' } : { view: 'loupe' }),

  exitLoupe: () => set({ view: 'grid', zoom: 'fit', compareWith: null, activeSide: 'b' }),

  /**
   * Pins the current photo as the left side and moves to the next one, so the
   * arrows walk the right side against a fixed reference.
   */
  toggleCompare: () => {
    const { compareWith, focused, photos } = get()
    if (compareWith !== null) {
      set({ compareWith: null, activeSide: 'b', zoom: 'fit' })
      return
    }
    if (photos.length < 2 || focused < 0) return

    const next = focused + 1 < photos.length ? focused + 1 : focused - 1
    set({ compareWith: focused, focused: next, activeSide: 'b', zoom: 'fit' })
  },

  toggleExif: () => {
    const next = !get().showExif
    writePreference('cull.showExif', next)
    set({ showExif: next })
  },

  toggleHints: () => {
    const next = !get().showHints
    writePreference('cull.showHints', next)
    set({ showHints: next })
  },

  toggleHistogram: () => {
    const next = !get().showHistogram
    writePreference('cull.showHistogram', next)
    set({ showHistogram: next })
  },

  swapSide: () => {
    if (get().compareWith === null) return
    set({ activeSide: get().activeSide === 'a' ? 'b' : 'a' })
  },

  applyColor: async (color) => {
    const { photos, compareWith, activeSide, focused } = get()
    const index = compareWith !== null && activeSide === 'a' ? compareWith : focused
    const current = photos[index]?.flags.color
    await get().applyFlags({ color: current === color ? null : color })
  },

  toggleZoom: () => set({ zoom: get().zoom === 'fit' ? 1 : 'fit' }),

  setZoom: (zoom) => set({ zoom }),

  setFitScale: (fitScale) => set({ fitScale }),

  zoomStep: (direction) => {
    const { zoom, fitScale } = get()
    const from = zoom === 'fit' ? fitScale : zoom
    set({ zoom: clampZoom(from * (direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP), fitScale) })
  },

  moveFocus: (delta) => set({ focused: clamp(get().focused + delta, get().photos.length) }),

  applyFlags: async (patch) => {
    const { photos, focused, selectedDay, compareWith, activeSide } = get()
    // While comparing, the keys act on whichever side is active.
    const index = compareWith !== null && activeSide === 'a' ? compareWith : focused
    const photo = photos[index]
    if (!photo || !selectedDay) return

    const before = photo.flags
    const after = { ...before, ...patch }

    // Optimistic: the badge must land on the keypress, not on the round trip.
    set({
      photos: photos.map((entry, at) => (at === index ? { ...entry, flags: after } : entry)),
      days: adjustPicks(
        get().days,
        selectedDay,
        (after.pick === 'pick' ? 1 : 0) - (before.pick === 'pick' ? 1 : 0)
      )
    })

    try {
      // Writes are not batched. better-sqlite3 is synchronous and invokes are
      // handled in order, so each keypress is durable the moment it lands and
      // a crash cannot lose a queued flag.
      const stored = await window.cull.setFlags(photo.id, patch)

      set({
        photos: get().photos.map((entry) =>
          entry.id === photo.id ? { ...entry, flags: stored } : entry
        )
      })
    } catch (cause) {
      // Put the optimistic change back the way it was.
      set({
        error: message(cause),
        photos: get().photos.map((entry) =>
          entry.id === photo.id ? { ...entry, flags: before } : entry
        ),
        days: adjustPicks(
          get().days,
          selectedDay,
          (before.pick === 'pick' ? 1 : 0) - (after.pick === 'pick' ? 1 : 0)
        )
      })
    }
  }
}))
