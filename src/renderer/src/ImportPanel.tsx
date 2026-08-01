import { useEffect, useState } from 'react'
import type { ImportMode, ImportProgress, ImportSummary } from '@shared/import'
import { useLibrary } from './store'

/** Import controls. The real flow gets designed later; this drives the pipeline. */
export function ImportPanel(): React.JSX.Element {
  const { library, refresh } = useLibrary()
  const [source, setSource] = useState<string | null>(null)
  const [mode, setMode] = useState<ImportMode>('copy')
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => window.cull.onImportProgress(setProgress), [])

  async function chooseSource(): Promise<void> {
    const chosen = await window.cull.pickFolder('source')
    if (chosen) {
      setSource(chosen)
      setSummary(null)
    }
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

  return (
    <section className="import">
      <div className="row">
        <button type="button" onClick={() => void chooseSource()} disabled={running}>
          Choose card
        </button>
        <span className="path">{source ?? 'no card chosen'}</span>
      </div>

      <div className="row">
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

        <button type="button" onClick={() => void run()} disabled={!source || !library || running}>
          {running ? 'Importing…' : 'Import'}
        </button>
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
