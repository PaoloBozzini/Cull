import type { ImportFailure } from '@shared/import'
import type { PhotoWithFlags } from '@shared/library'
import type { LibraryHandle } from './library'
import { resolveInLibrary } from './library/paths'
import { writePhotoMetadata, type TagWriter } from './xmp'

/**
 * How long changes pile up before they reach the files. Long enough that
 * typing three tags in a row is one write, short enough that the files are
 * current by the time you have looked at the next photo.
 */
export const WRITE_DELAY_MS = 800

export interface MetadataQueue {
  /** Records that a photo's metadata no longer matches its files. */
  mark: (photoId: number) => void
  /** Writes everything pending and waits for it. For quit, and for export. */
  flush: () => Promise<void>
}

export interface QueueDeps {
  /** Read per write, because the open library can change under the queue. */
  library: () => LibraryHandle | null
  tool: TagWriter
  /**
   * Called once per photo that could not be written. A failure matters: the
   * tag is in the database but not in the file, so it would not survive the
   * photo being moved — which is the entire point of writing it.
   */
  onError: (failure: ImportFailure) => void
  delayMs?: number
}

/**
 * Batches metadata writes behind a delay, off the keypress path.
 *
 * The timer is not restarted by later marks, so a long tagging session still
 * reaches disk every {@link WRITE_DELAY_MS} rather than only when it stops.
 * Writes run one at a time: exiftool rewrites whole files, and two writes
 * racing on one photo could interleave.
 */
export function createMetadataQueue({
  library,
  tool,
  onError,
  delayMs = WRITE_DELAY_MS
}: QueueDeps): MetadataQueue {
  const dirty = new Set<number>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let running: Promise<void> = Promise.resolve()

  async function drain(): Promise<void> {
    const handle = library()
    const ids = [...dirty]
    dirty.clear()
    if (!handle) return

    for (const photoId of ids) {
      // The read is inside the try with the write: reading the row can fail
      // too — the library can be closed under a drain that is already in
      // flight — and an escaping throw would leave `running` rejected, which
      // silently kills every drain after it.
      let photo: PhotoWithFlags | null = null

      try {
        photo = handle.getPhoto(photoId)
        // Gone, or trashed since the change — nothing to write to.
        if (!photo || photo.deletedAt !== null) continue

        await writePhotoMetadata(
          photo,
          {
            jpg: resolveInLibrary(handle.root, photo.jpgPath),
            raw: photo.rawPath ? resolveInLibrary(handle.root, photo.rawPath) : null
          },
          tool
        )

        // Only on success: a photo left unmarked is picked up again the next
        // time the library opens. A change made *during* this write cleared
        // the mark and is already back in `dirty`, so the next drain re-writes
        // it and the mark ends up honest either way.
        handle.markMetadataWritten(photoId, new Date().toISOString())
      } catch (cause) {
        // The photo is left pending either way, so the write is retried when
        // the library is next opened.
        onError({
          fileName: photo?.jpgPath ?? `photo ${photoId}`,
          reason: cause instanceof Error ? cause.message : String(cause)
        })
      }
    }
  }

  /**
   * Queues the next drain behind the one running. The `catch` keeps the chain
   * resolved: a rejected `running` would make every later `then(drain)` skip
   * its drain, and the queue would go quietly dead for the rest of the session.
   */
  function chain(): Promise<void> {
    return running.then(drain).catch(() => undefined)
  }

  function schedule(): void {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      running = chain()
    }, delayMs)
  }

  return {
    mark: (photoId) => {
      dirty.add(photoId)
      schedule()
    },

    flush: async () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      // Chained rather than awaited directly, so a flush during a drain waits
      // for that drain and then writes whatever it did not include.
      running = chain()
      await running
    }
  }
}
