import { useEffect, useState } from 'react'
import type { ImportMode, ImportProgress, ImportSummary } from '@shared/import'

/**
 * A working stub for import. The real shell — libraries tree, grid, loupe —
 * lands in later issues; this exists so the pipeline is reachable end to end.
 */
export function App(): React.JSX.Element {
  const [source, setSource] = useState<string | null>(null)
  const [library, setLibrary] = useState<string | null>(null)
  const [mode, setMode] = useState<ImportMode>('copy')
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => window.cull.onImportProgress(setProgress), [])

  async function choose(purpose: 'source' | 'library'): Promise<void> {
    const chosen = await window.cull.pickFolder(purpose)
    if (!chosen) return
    if (purpose === 'source') setSource(chosen)
    else setLibrary(chosen)
    setSummary(null)
  }

  async function runImport(): Promise<void> {
    if (!source || !library) return

    setError(null)
    setSummary(null)
    setProgress(null)
    setRunning(true)
    try {
      const result = await window.cull.runImport({ sourceDir: source, libraryRoot: library, mode })
      // null means a move was not confirmed.
      if (result) setSummary(result)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRunning(false)
      setProgress(null)
    }
  }

  return (
    <main className="shell">
      <h1>Cull</h1>

      <div className="row">
        <button type="button" onClick={() => void choose('source')} disabled={running}>
          Choose card
        </button>
        <span className="path">{source ?? 'no card chosen'}</span>
      </div>

      <div className="row">
        <button type="button" onClick={() => void choose('library')} disabled={running}>
          Choose library
        </button>
        <span className="path">{library ?? 'no library chosen'}</span>
      </div>

      <div className="row">
        <label>
          <input
            type="radio"
            name="mode"
            checked={mode === 'copy'}
            onChange={() => setMode('copy')}
            disabled={running}
          />
          Copy
        </label>
        <label>
          <input
            type="radio"
            name="mode"
            checked={mode === 'move'}
            onChange={() => setMode('move')}
            disabled={running}
          />
          Move (asks first)
        </label>
      </div>

      <button
        type="button"
        onClick={() => void runImport()}
        disabled={!source || !library || running}
      >
        {running ? 'Importing…' : 'Import'}
      </button>

      {progress && progress.total > 0 && (
        <p className="path">
          {progress.done} / {progress.total} {progress.fileName}
        </p>
      )}

      {error && <p className="error">{error}</p>}

      {summary && (
        <section className="plan">
          <p>
            {summary.imported} imported · {summary.skipped} already there · {summary.registered}{' '}
            recorded · {summary.lowresCreated} proxies · {summary.unpaired.length} without a RAW ·{' '}
            {summary.failures.length} failed
          </p>
          <ul>
            {summary.days.map((day) => (
              <li key={day}>
                <span>{day}</span>
              </li>
            ))}
          </ul>
          {summary.failures.map((failure) => (
            <p className="error" key={failure.fileName}>
              {failure.fileName}: {failure.reason}
            </p>
          ))}
        </section>
      )}
    </main>
  )
}
