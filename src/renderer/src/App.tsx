import { DaysSidebar } from './DaysSidebar'
import { ExportPanel } from './ExportPanel'
import { ImportPanel } from './ImportPanel'
import { PhotoGrid } from './PhotoGrid'
import { useLibrary } from './store'
import { useCullKeys } from './useCullKeys'

export function App(): React.JSX.Element {
  const { library, selectedDay, photos, error, openLibrary } = useLibrary()

  useCullKeys()

  async function chooseLibrary(): Promise<void> {
    const chosen = await window.cull.pickFolder('library')
    if (chosen) await openLibrary(chosen)
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Cull</span>
        <button type="button" onClick={() => void chooseLibrary()}>
          {library ? 'Change library' : 'Open library'}
        </button>
        {selectedDay && (
          <span className="path">
            {selectedDay} · {photos.length} photo{photos.length === 1 ? '' : 's'}
          </span>
        )}
        {photos.length > 0 && (
          <span className="keys">
            <span>
              <kbd>←</kbd> <kbd>→</kbd> move
            </span>
            <span>
              <kbd>P</kbd> pick
            </span>
            <span>
              <kbd>X</kbd> reject
            </span>
            <span>
              <kbd>U</kbd> clear
            </span>
            <span>
              <kbd>1</kbd>–<kbd>5</kbd> rate
            </span>
          </span>
        )}
      </header>

      {error && <p className="error topbar-error">{error}</p>}

      <div className="body">
        <DaysSidebar />
        <main className="content">
          <PhotoGrid />
        </main>
      </div>

      <footer className="bottombar">
        <ImportPanel />
        <ExportPanel />
      </footer>
    </div>
  )
}
