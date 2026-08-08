import type { ExifTool, WriteTags } from 'exiftool-vendored'
import type { PhotoWithFlags } from '@shared/library'

/** Just enough of ExifTool to write tags, so tests can pass a stub. */
export type TagWriter = Pick<ExifTool, 'write'>

/**
 * Fields keyed by group, as `XMP-dc:Subject`. exiftool takes these; its
 * `WriteTags` type only models the unqualified names, so the write below casts
 * once rather than every field being fought with individually.
 */
export type MetadataFields = Record<string, string | number | string[]>

/**
 * Lightroom's colour labels are capitalised words in `XMP:Label`. Writing the
 * same spelling is what makes a cull open in Lightroom already labelled.
 */
function labelFor(color: string | null): string {
  if (!color) return ''
  return color.charAt(0).toUpperCase() + color.slice(1)
}

/**
 * What gets written into a file's metadata.
 *
 * Every field is group-qualified. Writing plain `Subject` *and* plain
 * `Keywords` looks like belt and braces but is not: exiftool routes both to
 * the same underlying list and appends, so a photo tagged "portrait" comes
 * back tagged "portrait, portrait". Naming the groups writes each field once.
 *
 * `XMP-dc:Subject` is the keyword field every modern app reads. `IPTC:Keywords`
 * is the legacy one, written alongside it for older software — and only into
 * the JPG, since an XMP sidecar cannot hold IPTC.
 *
 * Rating and Label ride along because they are standard fields with the same
 * meaning everywhere: a photo that leaves this library keeps its stars. An
 * empty list, a zero and an empty string clear them, which is how removing the
 * last tag from a photo reaches the file.
 */
export function tagsToWrite(photo: PhotoWithFlags, includeIptc: boolean): MetadataFields {
  return {
    'XMP-dc:Subject': photo.tags,
    'XMP:Rating': photo.flags.rating,
    'XMP:Label': labelFor(photo.flags.color),
    ...(includeIptc ? { 'IPTC:Keywords': photo.tags } : {})
  }
}

/**
 * Writes a photo's tags, rating and colour into the files that carry it.
 *
 * The JPG is written in place: XMP lives in a segment of its own, so nothing
 * about the image data is touched, and exiftool writes to a temporary file and
 * renames, so an interrupted write cannot leave a half-written JPG.
 *
 * A RAW gets a `.xmp` sidecar beside it rather than being rewritten. Writing
 * inside a proprietary RAW risks its maker notes, and every RAW developer
 * already looks for the sidecar — it is the convention, not a fallback.
 *
 * Returns the paths written, so a caller can report what actually happened.
 */
export async function writePhotoMetadata(
  photo: PhotoWithFlags,
  paths: { jpg: string; raw: string | null },
  tool: TagWriter
): Promise<string[]> {
  const written: string[] = []

  // -overwrite_original, or exiftool leaves a _original copy of every JPG
  // beside it and quietly doubles the size of the library.
  await tool.write(paths.jpg, tagsToWrite(photo, true) as WriteTags, {
    writeArgs: ['-overwrite_original']
  })
  written.push(paths.jpg)

  if (paths.raw) {
    const sidecar = sidecarFor(paths.raw)
    await tool.write(sidecar, tagsToWrite(photo, false) as WriteTags, {
      writeArgs: ['-overwrite_original']
    })
    written.push(sidecar)
  }

  return written
}

/**
 * The sidecar path for a RAW. The extension is replaced rather than appended —
 * `DSC_1234.xmp`, not `DSC_1234.NEF.xmp` — because that is the name Lightroom
 * and Capture One look for.
 */
export function sidecarFor(rawPath: string): string {
  const dot = rawPath.lastIndexOf('.')
  const slash = Math.max(rawPath.lastIndexOf('/'), rawPath.lastIndexOf('\\'))
  return dot > slash ? `${rawPath.slice(0, dot)}.xmp` : `${rawPath}.xmp`
}

/**
 * Keywords already in a file, for adopting tags made in another app. Both
 * fields are read because a file written by older software may only have the
 * IPTC one.
 */
export function keywordsFrom(tags: { Subject?: unknown; Keywords?: unknown }): string[] {
  const found = [...asList(tags.Subject), ...asList(tags.Keywords)]
  // Case-insensitive dedupe, matching how the database stores them.
  const seen = new Map<string, string>()
  for (const tag of found) {
    if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag)
  }
  return [...seen.values()]
}

/** exiftool returns a bare string when a file has exactly one keyword. */
function asList(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string')
  return []
}
