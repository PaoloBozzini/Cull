import { DaysSidebar } from './DaysSidebar'
import { Compare } from './Compare'
import { KeyHints } from './KeyHints'
import { LibraryActions } from './LibraryActions'
import { LibraryStatus } from './LibraryStatus'
import { FilterBar } from './FilterBar'
import { ImportPanel } from './ImportPanel'
import { Loupe } from './Loupe'
import { Overlays } from './Overlays'
import { PhotoGrid } from './PhotoGrid'
import { useLibrary } from './store'
import { useCullKeys } from './useCullKeys'

export function App(): React.JSX.Element {
  const { library, selectedDay, photos, openLibrary } = useLibrary()

  useCullKeys()

  async function chooseLibrary(): Promise<void> {
    const chosen = await window.cull.pickFolder('library')
    if (chosen) await openLibrary(chosen)
  }

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Cull</span>
        {/* Also reachable from the import row; kept here because opening a
            library to cull is not an import. */}
        <button
          type="button"
          title={library ? 'Change library' : 'Open a library'}
          onClick={() => void chooseLibrary()}
        >
          {library ? library.name : 'Open library'}
        </button>
        <LibraryActions />
        {selectedDay && <span className="path">{selectedDay}</span>}
        {photos.length > 0 && <KeyHints view="grid" />}
      </header>

      <LibraryStatus />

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
      </footer>
    </div>
  )
}
