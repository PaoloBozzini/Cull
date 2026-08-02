import { useEffect, useState } from 'react'
import type { ImportMode, ImportProgress, ImportSummary } from '@shared/import'
import { blockerMessage, importBlocker } from './importReadiness'
import { useLibrary } from './store'

/** Shortens a long path to something that still identifies the folder. */
function shorten(path: string): string {
  const parts = path.split('/').filter(Boolean)
  return parts.length <= 2 ? path : `…/${parts.slice(-2).join('/')}`
}

/**
 * Both ends of an import in one row, in the order the files travel:
 *
 *     Import from [ source ] -> Library [ destination ]   Copy|Move   [ Import ]
 *
 * They used to sit in different parts of the window with nothing stating the
 * direction, which made "Choose card" and "Change library" read as unrelated
 * features rather than two halves of one operation.
 */
export function ImportPanel(): React.JSX.Element {
  const { library, openLibrary, refresh } = useLibrary()
  const [source, setSource] = useState<string | null>(null)
  const [mode, setMode] = useState<ImportMode>('copy')
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => window.cull.onImportProgress(setProgress), [])

  async function chooseSource(): Promise<void> {
    // Deliberately not remembered between sessions: a card is transient, and a
    // stale path pointing at an unmounted volume is worse than no default.
    const chosen = await window.cull.pickFolder('source')
    if (chosen) {
      setSource(chosen)
      setSummary(null)
    }
  }

  async function chooseLibrary(): Promise<void> {
    const chosen = await window.cull.pickFolder('library')
    if (chosen) await openLibrary(chosen)
  }

  async function run(): Promise<void> {
    if (!source || !library) return

    setError(null)
    setSummary(null)
    setRunning(true)
    try {
      const result = await window.cull.runImport({
        sourceDir: source,
        libraryRoot: library.root,
        mode
      })
      // null means a move was not confirmed.
      if (result) {
        setSummary(result)
        await refresh()
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRunning(false)
      setProgress(null)
    }
  }

  const blocker = importBlocker({ source, libraryRoot: library?.root ?? null, running })
  const reason = blockerMessage(blocker)

  return (
    <section className="import">
      <div className="row import-row">
        <label className="end">
          <span className="end-label">Import from</span>
          <button type="button" onClick={() => void chooseSource()} disabled={running}>
            {source ? shorten(source) : 'Choose folder…'}
          </button>
        </label>

        <span className="arrow" aria-hidden="true">
          →
        </span>

        <label className="end">
          <span className="end-label">Library</span>
          <button
            type="button"
            title={library ? 'Change library' : 'Open a library'}
            onClick={() => void chooseLibrary()}
            disabled={running}
          >
            {library ? library.name : 'Open library…'}
          </button>
        </label>

        <span className="modes">
          {(['copy', 'move'] as const).map((option) => (
            <label key={option}>
              <input
                type="radio"
                name="mode"
                checked={mode === option}
                onChange={() => setMode(option)}
                disabled={running}
              />
              {option === 'copy' ? 'Copy' : 'Move (asks first)'}
            </label>
          ))}
        </span>

        <button type="button" onClick={() => void run()} disabled={blocker !== null}>
          {running ? 'Importing…' : 'Import'}
        </button>

        {reason && <span className="path reason">{reason}</span>}
      </div>

      {progress && progress.total > 0 && (
        <p className="path">
          {progress.done} / {progress.total} {progress.fileName}
        </p>
      )}

      {error && <p className="error">{error}</p>}

      {summary && (
        <p className="path">
          {summary.imported} imported · {summary.skipped} already there · {summary.registered}{' '}
          recorded · {summary.lowresCreated} proxies · {summary.unpaired.length} without a RAW ·{' '}
          {summary.failures.length} failed
        </p>
      )}
    </section>
  )
}
