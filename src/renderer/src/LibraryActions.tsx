import { useLibrary } from './store'

/**
 * Library-wide actions live in the topbar, beside the library they act on.
 *
 * They are not part of importing — you rescan and export a library you already
 * have — so sitting in the import bar made them read as steps of an import.
 */
export function LibraryActions(): React.JSX.Element | null {
  const { library, busy, rescan, planExport } = useLibrary()

  if (!library) return null

  return (
    <span className="library-actions">
      <button
        type="button"
        title="Bring the database back in line with the files on disk"
        onClick={() => void rescan()}
        disabled={busy}
      >
        Rescan
      </button>
      <button
        type="button"
        title="Copy the picked photos and their RAWs into Selected/"
        onClick={() => void planExport()}
        disabled={busy}
      >
        Export picks…
      </button>
    </span>
  )
}
