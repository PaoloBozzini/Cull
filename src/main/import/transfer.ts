import { constants } from 'node:fs'
import { copyFile, link, stat, unlink, utimes } from 'node:fs/promises'
import type { ImportMode } from '@shared/import'

export type TransferResult = 'transferred' | 'skipped'

/** Same volume, but the filesystem cannot hardlink (FAT has no links). */
const CANNOT_LINK = ['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EMLINK']

function errnoCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  return (error as NodeJS.ErrnoException).code
}

/**
 * Moves or copies one file into the library, never overwriting.
 *
 * Both paths refuse to clobber at the syscall level rather than with a
 * check-then-write that could race:
 *
 * - copy uses `COPYFILE_EXCL`, which is what `cp -n` gave the script
 * - move uses `link` then `unlink`, because `rename` *replaces* its
 *   destination silently and would quietly destroy a file already in the
 *   library
 *
 * A card and a library are on different volumes essentially always, so the
 * cross-device fallback is the normal path, not the exception.
 */
export async function transferFile(
  srcPath: string,
  destPath: string,
  mode: ImportMode
): Promise<TransferResult> {
  const source = await stat(srcPath)

  if (mode === 'move') {
    try {
      await link(srcPath, destPath)
      await unlink(srcPath)
      return 'transferred'
    } catch (error) {
      const code = errnoCode(error)
      if (code === 'EEXIST') return 'skipped'
      if (!code || !CANNOT_LINK.includes(code)) throw error
    }

    const copied = await copyExclusive(srcPath, destPath)
    if (copied === 'skipped') return 'skipped'

    await utimes(destPath, source.atime, source.mtime)
    await unlink(srcPath)
    return 'transferred'
  }

  const copied = await copyExclusive(srcPath, destPath)
  if (copied === 'transferred') {
    // copyFile does not carry timestamps across, and `mv` preserved them.
    await utimes(destPath, source.atime, source.mtime)
  }
  return copied
}

async function copyExclusive(srcPath: string, destPath: string): Promise<TransferResult> {
  try {
    await copyFile(srcPath, destPath, constants.COPYFILE_EXCL)
    return 'transferred'
  } catch (error) {
    if (errnoCode(error) === 'EEXIST') return 'skipped'
    throw error
  }
}
