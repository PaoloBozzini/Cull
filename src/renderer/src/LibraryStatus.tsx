import { useLibrary } from './store'

/**
 * What the library-wide actions had to say, directly under the buttons that
 * started them.
 *
 * The export confirmation lives here rather than in a dialog so the plan — how
 * many photos, how many without a RAW, how many stems had to be renamed — is
 * readable while deciding, not a line to skim past.
 */
export function LibraryStatus(): React.JSX.Element | null {
  const {
    error,
    rescanSummary,
    rejectsSummary,
    exportPlan,
    exportSummary,
    busy,
    runExport,
    dismissStatus
  } = useLibrary()

  if (!error && !rescanSummary && !rejectsSummary && !exportPlan && !exportSummary) return null

  return (
    <div className="status-strip">
      {error && <span className="error">{error}</span>}

      {rescanSummary && (
        <span className="path">
          Rescanned {rescanSummary.daysScanned} day
          {rescanSummary.daysScanned === 1 ? '' : 's'} · {rescanSummary.registered} recorded ·{' '}
          {rescanSummary.lowresCreated} new proxies · {rescanSummary.nowMissing} now missing ·{' '}
          {rescanSummary.restored} restored
        </span>
      )}

      {rejectsSummary && (
        <span className="path">
          {rejectsSummary.photos} rejected photo{rejectsSummary.photos === 1 ? '' : 's'} removed ·{' '}
          {rejectsSummary.trashed} file{rejectsSummary.trashed === 1 ? '' : 's'} in the Trash
          {rejectsSummary.alreadyGone > 0 && ` · ${rejectsSummary.alreadyGone} already gone`}
        </span>
      )}

      {rejectsSummary && rejectsSummary.failures.length > 0 && (
        <span className="warn">
          Could not trash: {rejectsSummary.failures.map((failure) => failure.fileName).join(', ')}
        </span>
      )}

      {exportPlan && (
        <>
          <span className="path">
            {exportPlan.counts.jpg} JPG · {exportPlan.counts.raw} RAW ·{' '}
            {exportPlan.counts.missingRaw} without a RAW
            {exportPlan.counts.renamed > 0 && ` · ${exportPlan.counts.renamed} renamed`}
          </span>

          {exportPlan.missingRaw.length > 0 && (
            <span className="warn">No RAW for: {exportPlan.missingRaw.join(', ')}</span>
          )}

          <button type="button" onClick={() => void runExport()} disabled={busy}>
            {busy ? 'Exporting…' : `Copy ${exportPlan.counts.jpg} to Selected/`}
          </button>
        </>
      )}

      {exportSummary && (
        <span className="path">
          {exportSummary.jpgExported} JPG exported · {exportSummary.rawCopied} RAW copied ·{' '}
          {exportSummary.rawMissing} RAW missing
          {exportSummary.skipped > 0 && ` · ${exportSummary.skipped} already there`} →{' '}
          {exportSummary.selectedPath}
        </span>
      )}

      <button
        type="button"
        className="hint-dismiss"
        aria-label="Dismiss"
        title="Dismiss"
        onClick={dismissStatus}
      >
        ×
      </button>
    </div>
  )
}
