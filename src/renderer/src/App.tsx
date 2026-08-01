import { useState } from 'react'
import type { ImportPlan } from '@shared/import'

/**
 * A working stub for the import scan. The real shell — libraries tree, grid,
 * loupe — lands in later issues; this exists so the scan is reachable.
 */
export function App(): React.JSX.Element {
  const [source, setSource] = useState<string | null>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function chooseAndScan(): Promise<void> {
    setError(null)

    const chosen = await window.cull.pickFolder('source')
    if (!chosen) return

    setSource(chosen)
    setPlan(null)
    setScanning(true)
    try {
      setPlan(await window.cull.scanSource(chosen))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setScanning(false)
    }
  }

  return (
    <main className="shell">
      <h1>Cull</h1>

      <button type="button" onClick={() => void chooseAndScan()} disabled={scanning}>
        {scanning ? 'Scanning…' : 'Choose a card to scan'}
      </button>

      {source && <p className="path">{source}</p>}
      {error && <p className="error">{error}</p>}

      {plan && (
        <section className="plan">
          <p>
            {plan.counts.jpg} JPG · {plan.counts.raw} RAW · {plan.counts.unknownDate} without a date
          </p>
          <ul>
            {plan.days.map((day) => (
              <li key={day}>
                <span>{day}</span>
                <span>{plan.items.filter((item) => item.day === day).length}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
