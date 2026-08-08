import { useEffect } from 'react'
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
import { PhotoMenu } from './PhotoMenu'
import { TagBar } from './TagBar'
import { useLibrary } from './store'
import { useCullKeys } from './useCullKeys'

export function App(): React.JSX.Element {
  const { library, selectedDay, photos, openLibrary, loadEditors } = useLibrary()

  useCullKeys()

  // The editor list is a preference file, not library data, so it loads once
  // rather than per library.
  useEffect(() => {
    void loadEditors()
  }, [loadEditors])

  // A tag that reached the database but not the file has to be visible: it
  // would not survive the photo being moved, which is the point of tagging.
  useEffect(
    () =>
      window.cull.onMetadataError((failure) =>
        useLibrary.setState({
          error: `Could not write metadata into ${failure.fileName}: ${failure.reason}`
        })
      ),
    []
  )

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
      <TagBar />
      <Compare />
      <PhotoMenu />

      <footer className="bottombar">
        <ImportPanel />
      </footer>
    </div>
  )
}
