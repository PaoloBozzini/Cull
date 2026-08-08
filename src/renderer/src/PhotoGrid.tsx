import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cullUrl } from '@shared/protocol'
import { thumbPathFor } from '@shared/thumbs'
import type { PhotoWithFlags } from '@shared/library'
import { useLibrary } from './store'
import { gridWindow, scrollToIndex } from './virtual'

const PICK_BADGE: Record<PhotoWithFlags['flags']['pick'], string | null> = {
  none: null,
  pick: '✓',
  reject: '✕'
}

/** Must match the CSS; the layout maths cannot read these back cheaply. */
const MIN_CELL_WIDTH = 200
const CELL_HEIGHT = 190
const GAP = 16

function Cell({
  photo,
  isFocused,
  onFocus,
  onOpen,
  onMenu
}: {
  photo: PhotoWithFlags
  isFocused: boolean
  onFocus: () => void
  onOpen: () => void
  onMenu: (event: React.MouseEvent) => void
}): React.JSX.Element {
  const badge = PICK_BADGE[photo.flags.pick]

  return (
    <figure
      className={`cell pick-${photo.flags.pick}${isFocused ? ' focused' : ''}`}
      onClick={onFocus}
      // Single click only moves focus, because that is what the flag keys act
      // on and moving without opening is a real thing to want.
      onDoubleClick={onOpen}
      onContextMenu={onMenu}
    >
      {photo.missingAt ? (
        <div className="missing gone">file missing</div>
      ) : (
        // The grid-sized thumbnail, not the 1920px proxy: decoding a proxy per
        // cell is what makes a large day stutter.
        <img
          src={cullUrl(thumbPathFor(photo.day, photo.stem))}
          alt={photo.stem}
          loading="lazy"
          decoding="async"
        />
      )}

      <figcaption>
        <span className="stem">{photo.stem}</span>
        <span className="marks">
          {badge && <span className={`badge ${photo.flags.pick}`}>{badge}</span>}
          {photo.flags.rating > 0 && (
            <span className="rating">{'★'.repeat(photo.flags.rating)}</span>
          )}
          {photo.flags.color && <span className={`swatch ${photo.flags.color}`} />}
          {!photo.rawPath && <span className="norawtag">no RAW</span>}
          {photo.missingAt && <span className="gonetag">gone</span>}
        </span>
      </figcaption>
    </figure>
  )
}

export function PhotoGrid(): React.JSX.Element {
  const { library, selectedDay, photos, focused, loadingPhotos, focus, toggleView, openMenu } =
    useLibrary()

  const scrollerRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [scrollTop, setScrollTop] = useState(0)

  // Observe the scroller, not the window: the sidebar and the bars change the
  // available width without the window ever resizing.
  useLayoutEffect(() => {
    const element = scrollerRef.current
    if (!element) return

    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setViewport({ width: entry.contentRect.width, height: entry.contentRect.height })
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const slice = gridWindow(photos.length, {
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    scrollTop,
    minCellWidth: MIN_CELL_WIDTH,
    cellHeight: CELL_HEIGHT,
    gap: GAP
  })

  // Arrowing past the fold has to bring the focused cell with it. That cell may
  // not be mounted, so this works from geometry rather than scrollIntoView.
  useEffect(() => {
    const element = scrollerRef.current
    if (!element || focused < 0 || viewport.height === 0) return

    const target = scrollToIndex(
      focused,
      {
        viewportHeight: viewport.height,
        scrollTop: element.scrollTop,
        cellHeight: CELL_HEIGHT,
        gap: GAP
      },
      slice.columns
    )
    if (target !== null) element.scrollTo({ top: target })
  }, [focused, viewport.height, slice.columns])

  let content: React.JSX.Element
  if (!library) {
    content = <p className="empty">Open a library to get started.</p>
  } else if (!selectedDay) {
    content = <p className="empty">Nothing imported yet. Import a card to begin.</p>
  } else if (loadingPhotos && photos.length === 0) {
    content = <p className="empty">Loading…</p>
  } else if (photos.length === 0) {
    content = <p className="empty">No photos in {selectedDay}.</p>
  } else {
    content = (
      // The spacer reserves the whole day so the scrollbar stays honest; only
      // the visible slice is mounted inside it.
      <div className="grid-spacer" style={{ height: `${slice.totalHeight}px` }}>
        <div
          className="grid"
          style={{
            transform: `translateY(${slice.offsetY}px)`,
            gridTemplateColumns: `repeat(${slice.columns}, minmax(0, 1fr))`
          }}
        >
          {photos.slice(slice.startIndex, slice.endIndex).map((photo, offset) => {
            const index = slice.startIndex + offset
            return (
              <Cell
                key={photo.id}
                photo={photo}
                isFocused={index === focused}
                onFocus={() => focus(index)}
                onOpen={() => {
                  focus(index)
                  toggleView()
                }}
                // Right-click also moves focus, so the menu and the flag keys
                // never act on different photos.
                onMenu={(event) => {
                  event.preventDefault()
                  focus(index)
                  openMenu(event.clientX, event.clientY)
                }}
              />
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      className="scroller"
      ref={scrollerRef}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      {content}
    </div>
  )
}
