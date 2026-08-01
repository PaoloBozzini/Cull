import { useState } from 'react'
import type { ExportPlan, ExportSummary } from '@shared/export'
import { useLibrary } from './store'

/**
 * Export shows the plan before it touches anything, so the missing-RAW list and
 * any renamed stems are visible before the copy starts.
 */
export function ExportPanel(): React.JSX.Element {
  const { library } = useLibrary()
  const [plan, setPlan] = useState<ExportPlan | null>(null)
  const [summary, setSummary] = useState<ExportSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function preview(): Promise<void> {
    setError(null)
    setSummary(null)
    setBusy(true)
    try {
      setPlan(await window.cull.planExport())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  async function run(): Promise<void> {
    setError(null)
    setBusy(true)
    try {
      const result = await window.cull.runExport('copy')
      // null means a move was not confirmed.
      if (result) {
        setSummary(result)
        setPlan(null)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="export">
      <div className="row">
        <button type="button" onClick={() => void preview()} disabled={!library || busy}>
          Export picks…
        </button>

        {plan && (
          <>
            <span className="path">
              {plan.counts.jpg} JPG · {plan.counts.raw} RAW · {plan.counts.missingRaw} without a RAW
              {plan.counts.renamed > 0 && ` · ${plan.counts.renamed} renamed`}
            </span>
            <button type="button" onClick={() => void run()} disabled={busy}>
              {busy ? 'Exporting…' : `Copy ${plan.counts.jpg} to Selected/`}
            </button>
          </>
        )}
      </div>

      {plan && plan.missingRaw.length > 0 && (
        <p className="warn">No RAW for: {plan.missingRaw.join(', ')}</p>
      )}

      {error && <p className="error">{error}</p>}

      {summary && (
        <p className="path">
          {summary.jpgExported} JPG exported · {summary.rawCopied} RAW copied · {summary.rawMissing}{' '}
          RAW missing
          {summary.skipped > 0 && ` · ${summary.skipped} already there`} → {summary.selectedPath}
        </p>
      )}
    </section>
  )
}
