import { exiftool, type ExifTool } from 'exiftool-vendored'
import { UNKNOWN_DAY } from '@shared/library'
import { toDayBucket } from './bucket'

/** Just enough of ExifTool to read tags, so tests can pass a stub. */
export type TagReader = Pick<ExifTool, 'read'>

/**
 * Reads DateTimeOriginal for every path and maps it to a day bucket.
 *
 * `exiftool` is a long-lived process pool: the batch never pays exiftool's
 * (considerable) startup cost per file, which is what made the original script
 * slow on a full card.
 *
 * A file that cannot be read is not an error — it lands in the unknown bucket,
 * same as one with no date tag.
 */
export async function readCaptureDays(
  paths: string[],
  tool: TagReader = exiftool
): Promise<Map<string, string>> {
  const entries = await Promise.all(
    paths.map(async (path): Promise<readonly [string, string]> => {
      try {
        const tags = await tool.read(path)
        return [path, toDayBucket(tags.DateTimeOriginal)]
      } catch {
        return [path, UNKNOWN_DAY]
      }
    })
  )

  return new Map(entries)
}

/** Shuts the exiftool pool down. Call on app quit or the processes outlive it. */
export function endExifTool(): Promise<void> {
  return exiftool.end()
}

/**
 * Every tag exiftool can read, flattened to strings for display. Used only for
 * the metadata table, one photo at a time.
 */
export async function readFullExif(
  path: string,
  tool: TagReader = exiftool
): Promise<Record<string, string>> {
  try {
    const tags = await tool.read(path)
    const out: Record<string, string> = {}

    for (const [key, value] of Object.entries(tags)) {
      // Internal bookkeeping from exiftool itself, not metadata about the photo.
      if (key.startsWith('Source') || key === 'errors' || key === 'warnings') continue
      if (value === null || value === undefined) continue
      if (typeof value === 'object' && !('toString' in value)) continue

      const text = String(value)
      if (text !== '' && text !== '[object Object]') out[key] = text
    }

    return out
  } catch {
    return {}
  }
}
