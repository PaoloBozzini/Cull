import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname } from 'node:path'
import type { Editor } from '@shared/editors'

/**
 * The apps the user hands photos to. Stored beside the recent-libraries list
 * and for the same reason: which editors someone owns follows the person, not
 * the library folder.
 *
 * The store path is injected rather than read from `app.getPath('userData')`
 * so this stays testable without an Electron runtime.
 */

export function readEditors(storePath: string): Editor[] {
  let raw: string
  try {
    raw = readFileSync(storePath, 'utf8')
  } catch {
    return []
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (entry): entry is Editor =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as Editor).name === 'string' &&
        typeof (entry as Editor).path === 'string'
    )
  } catch {
    // A corrupt list is not worth failing a launch over.
    return []
  }
}

/** `…/Affinity Photo 2.app` becomes `Affinity Photo 2`. */
export function editorName(appPath: string): string {
  return basename(appPath, extname(appPath))
}

/** Appends the app, de-duplicated by path, keeping the order they were added. */
export function addEditor(storePath: string, appPath: string): Editor[] {
  const rest = readEditors(storePath).filter((entry) => entry.path !== appPath)
  const next = [...rest, { name: editorName(appPath), path: appPath }]

  mkdirSync(dirname(storePath), { recursive: true })
  writeFileSync(storePath, JSON.stringify(next, null, 2), 'utf8')
  return next
}

/**
 * Hands the file to the app.
 *
 * On macOS `open` is only a launcher — it exits once the app has the file, so
 * its exit code is worth waiting for and says whether the app was really found.
 * Elsewhere the child *is* the editor and outlives Cull, so it is detached and
 * only a failure to spawn can be reported.
 */
export function launch(appPath: string, filePath: string): Promise<void> {
  if (process.platform === 'darwin') {
    return new Promise((resolve, reject) => {
      const child = spawn('open', ['-a', appPath, filePath], {
        stdio: ['ignore', 'ignore', 'pipe']
      })

      let stderr = ''
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString()
      })
      child.once('error', reject)
      child.once('close', (code) => {
        if (code === 0) resolve()
        else reject(new Error(stderr.trim() || `open exited with ${String(code)}`))
      })
    })
  }

  return new Promise((resolve, reject) => {
    const child = spawn(appPath, [filePath], { detached: true, stdio: 'ignore' })
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
    child.once('error', reject)
  })
}
