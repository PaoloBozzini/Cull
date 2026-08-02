import { DaysSidebar } from './DaysSidebar'
import { Compare } from './Compare'
import { ExportPanel } from './ExportPanel'
import { FilterBar } from './FilterBar'
import { ImportPanel } from './ImportPanel'
import { Loupe } from './Loupe'
import { Overlays } from './Overlays'
import { PhotoGrid } from './PhotoGrid'
import { useLibrary } from './store'
import { useCullKeys } from './useCullKeys'

export function App(): React.JSX.Element {
  const { library, selectedDay, photos, error, view, openLibrary } = useLibrary()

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
        {selectedDay && <span className="path">{selectedDay}</span>}
        {photos.length > 0 && (
          <span className="keys">
            <span>
              <kbd>Enter</kbd> {view === 'loupe' ? 'grid' : 'loupe'}
            </span>
            {view === 'loupe' && (
              <span>
                <kbd>Z</kbd> fit/1:1
              </span>
            )}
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
            <span>
              <kbd>6</kbd>–<kbd>9</kbd> colour
            </span>
            <span>
              <kbd>C</kbd> compare
            </span>
            <span>
              <kbd>I</kbd> exif
            </span>
            <span>
              <kbd>H</kbd> histogram
            </span>
          </span>
        )}
      </header>

      {error && <p className="error topbar-error">{error}</p>}

      <div className="body">
        <DaysSidebar />
        <main className="content">
          <FilterBar />
          <PhotoGrid />
        </main>
      </div>

      <Loupe />
      <Overlays />
      <Compare />

      <footer className="bottombar">
        <ImportPanel />
        <ExportPanel />
      </footer>
    </div>
  )
}
