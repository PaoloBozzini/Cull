import { create } from 'zustand'
import type {
  ColorLabel,
  DaySummary,
  FlagPatch,
  PhotoFilter,
  PhotoWithFlags
} from '@shared/library'
import { normalizeTag } from '@shared/library'
import type { Editor } from '@shared/editors'
import type { LibraryInfo } from '@shared/ipc'
import type { ExportPlan, ExportSummary } from '@shared/export'
import type { RescanSummary } from '@shared/rescan'
import type { RejectsSummary } from '@shared/rejects'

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
  rejectsSummary: RejectsSummary | null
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

  /** Every tag in the library, for completing what is being typed. */
  libraryTags: string[]
  /** The tag bar is open over the current photo. */
  tagging: boolean

  /** Apps the photo can be handed to, and the one the O key reaches for. */
  editors: Editor[]
  lastEditor: string | null
  /** Where the "Open with" menu was opened, or null while it is closed. */
  menuAt: { x: number; y: number } | null

  openLibrary: (root: string) => Promise<void>
  selectDay: (day: string) => Promise<void>
  setFilter: (filter: PhotoFilter) => Promise<void>
  refresh: () => Promise<void>
  rescan: () => Promise<void>
  /** Sends the library's rejects to the Trash, after a native confirmation. */
  deleteRejects: () => Promise<void>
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

  openTags: () => void
  closeTags: () => void
  /** Tags the focused photo. Ignored when the tag is empty or already there. */
  addTag: (tag: string) => Promise<void>
  removeTag: (tag: string) => Promise<void>

  loadEditors: () => Promise<void>
  /** Opens the app picker; resolves to the app that was added, if any. */
  addEditor: () => Promise<Editor | null>
  /** Hands the focused photo to an app, or to the system default when null. */
  openWith: (editorPath: string | null) => Promise<void>
  /** The O key: straight into the last app used, no menu. */
  openInLastEditor: () => Promise<void>
  openMenu: (x: number, y: number) => void
  closeMenu: () => void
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

function writePreference(key: string, value: boolean | string): void {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // A blocked storage API is not worth failing a keystroke over.
  }
}

/** The app the O key uses; a string preference rather than a toggle. */
function readLastEditor(): string | null {
  try {
    return window.localStorage.getItem('cull.lastEditor')
  } catch {
    return null
  }
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * The photo the flag keys, the context menu and the editor all act on: the
 * focused one, or the pinned side while comparing.
 */
function activeIndex(state: LibraryState): number {
  return state.compareWith !== null && state.activeSide === 'a' ? state.compareWith : state.focused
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
      set({
        photos,
        focused: photos.length > 0 ? 0 : -1,
        compareWith: null,
        activeSide: 'b',
        // The bar belonged to the photo that just went away.
        tagging: false
      })
    }
  } catch (cause) {
    set({ error: message(cause) })
  } finally {
    set({ loadingPhotos: false })
  }
}

/** Replaces one photo's tags in the list, leaving everything else alone. */
function replaceTags(photos: PhotoWithFlags[], photoId: number, tags: string[]): PhotoWithFlags[] {
  return photos.map((entry) => (entry.id === photoId ? { ...entry, tags } : entry))
}

/**
 * Shared by addTag and removeTag: show the change immediately, then correct it
 * to whatever the database ended up with — or put it back on failure.
 *
 * Optimistic for the same reason flags are: a tag typed during a cull has to
 * appear on the keystroke, not after a round trip through exiftool.
 */
async function writeTags(
  set: Set,
  get: Get,
  photoId: number,
  optimistic: string[],
  write: () => Promise<string[]>
): Promise<void> {
  const before = get().photos.find((entry) => entry.id === photoId)?.tags ?? []
  set({ photos: replaceTags(get().photos, photoId, optimistic) })

  try {
    const tags = await write()
    set({
      photos: replaceTags(get().photos, photoId, tags),
      // A tag typed for the first time joins the completions right away.
      libraryTags: [...new Set([...get().libraryTags, ...tags])].sort()
    })
  } catch (cause) {
    set({ error: message(cause), photos: replaceTags(get().photos, photoId, before) })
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
  rejectsSummary: null,
  exportPlan: null,
  exportSummary: null,
  busy: false,
  loadingPhotos: false,
  error: null,
  libraryTags: [],
  tagging: false,
  editors: [],
  lastEditor: readLastEditor(),
  menuAt: null,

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
        rejectsSummary: null,
        exportPlan: null,
        exportSummary: null
      })

      set({ libraryTags: await window.cull.listTags() })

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
      // An import can bring in keywords the files already carried.
      set({ days, libraryTags: await window.cull.listTags() })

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
    set({ busy: true, error: null, rejectsSummary: null, exportPlan: null, exportSummary: null })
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

  deleteRejects: async () => {
    if (!get().library) return
    set({ busy: true, error: null, rescanSummary: null, exportPlan: null, exportSummary: null })
    try {
      const rejectsSummary = await window.cull.deleteRejects()
      // null means nothing to delete, or the confirmation was declined.
      if (rejectsSummary) {
        set({ rejectsSummary })
        // The deleted photos are gone from every listing, so the grid and the
        // day counts both have to come from the database again.
        await get().refresh()
      }
    } catch (cause) {
      set({ error: message(cause) })
    } finally {
      set({ busy: false })
    }
  },

  planExport: async () => {
    if (!get().library) return
    set({ busy: true, error: null, rescanSummary: null, rejectsSummary: null, exportSummary: null })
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
    set({
      rescanSummary: null,
      rejectsSummary: null,
      exportPlan: null,
      exportSummary: null,
      error: null
    }),

  focus: (index) => set({ focused: clamp(index, get().photos.length), tagging: false }),

  // Leaving the loupe resets the zoom, so the next photo opens fitted rather
  // than parked wherever the last pan left it.
  toggleView: () => set(get().view === 'loupe' ? { view: 'grid', zoom: 'fit' } : { view: 'loupe' }),

  exitLoupe: () =>
    set({ view: 'grid', zoom: 'fit', compareWith: null, activeSide: 'b', tagging: false }),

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
    const state = get()
    const current = state.photos[activeIndex(state)]?.flags.color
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
    const state = get()
    const { photos, selectedDay } = state
    const index = activeIndex(state)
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
  },

  openTags: () => {
    if (get().photos.length > 0) set({ tagging: true })
  },

  closeTags: () => set({ tagging: false }),

  addTag: async (tag) => {
    const state = get()
    const photo = state.photos[activeIndex(state)]
    const normalized = normalizeTag(tag)
    if (!photo || !normalized) return
    // Same tag in a different case is the same tag, as it is in the database.
    if (photo.tags.some((existing) => existing.toLowerCase() === normalized.toLowerCase())) return

    await writeTags(set, get, photo.id, [...photo.tags, normalized].sort(), () =>
      window.cull.addTag(photo.id, normalized)
    )
  },

  removeTag: async (tag) => {
    const state = get()
    const photo = state.photos[activeIndex(state)]
    if (!photo) return

    await writeTags(
      set,
      get,
      photo.id,
      photo.tags.filter((existing) => existing !== tag),
      () => window.cull.removeTag(photo.id, tag)
    )
  },

  loadEditors: async () => {
    try {
      set({ editors: await window.cull.listEditors() })
    } catch (cause) {
      set({ error: message(cause) })
    }
  },

  addEditor: async () => {
    try {
      const editors = await window.cull.addEditor()
      // null means the picker was cancelled.
      if (!editors) return null
      set({ editors })
      return editors[editors.length - 1] ?? null
    } catch (cause) {
      set({ error: message(cause) })
      return null
    }
  },

  openWith: async (editorPath) => {
    const state = get()
    const photo = state.photos[activeIndex(state)]
    if (!photo) return

    set({ menuAt: null })
    try {
      await window.cull.openWith(photo.id, editorPath)
      // The system default is a one-off choice, not something to come back to.
      if (editorPath !== null) {
        writePreference('cull.lastEditor', editorPath)
        set({ lastEditor: editorPath })
      }
    } catch (cause) {
      set({ error: message(cause) })
    }
  },

  openInLastEditor: async () => {
    const { editors, lastEditor } = get()
    const target = editors.find((entry) => entry.path === lastEditor) ?? editors[0]
    if (target) {
      await get().openWith(target.path)
      return
    }

    // No app added yet, so the first press is what adds one.
    const added = await get().addEditor()
    if (added) await get().openWith(added.path)
  },

  openMenu: (x, y) => set({ menuAt: { x, y } }),

  closeMenu: () => set({ menuAt: null })
}))

/** The photo an action lands on, for views that have to show its current state. */
export function useActivePhoto(): PhotoWithFlags | undefined {
  return useLibrary((state) => state.photos[activeIndex(state)])
}
