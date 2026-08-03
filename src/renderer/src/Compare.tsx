import { useRef, useState } from 'react'
import { cullUrl } from '@shared/protocol'
import type { PhotoWithFlags } from '@shared/library'
import { KeyHints } from './KeyHints'
import { useLibrary, type Zoom } from './store'

/**
 * Two frames side by side with a shared zoom and pan, for the case the grid
 * cannot settle: which of two nearly identical frames is sharper.
 *
 * The left side is pinned; the arrows walk the right side against it. Tab
 * swaps which side the flag keys act on.
 */

function Side({
  photo,
  active,
  label,
  zoom,
  pan
}: {
  photo: PhotoWithFlags
  active: boolean
  label: string
  zoom: Zoom
  pan: { x: number; y: number }
}): React.JSX.Element {
  const actual = zoom !== 'fit'

  return (
    <div className={active ? 'compare-side active' : 'compare-side'}>
      <img
        className={actual ? 'actual' : 'fit'}
        src={cullUrl(photo.jpgPath)}
        alt={photo.stem}
        draggable={false}
        style={
          actual
            ? {
                transform: `translate(${pan.x}px, ${pan.y}px)`,
                // One image pixel per device pixel, as in the loupe.
                width: photo.width
                  ? `${(photo.width * zoom) / window.devicePixelRatio}px`
                  : undefined
              }
            : undefined
        }
      />

      <div className="compare-bar">
        <span className="side-label">{label}</span>
        <span className="stem">{photo.stem}</span>
        <span className="marks">
          {photo.flags.pick === 'pick' && <span className="badge pick">✓</span>}
          {photo.flags.pick === 'reject' && <span className="badge reject">✕</span>}
          {photo.flags.rating > 0 && (
            <span className="rating">{'★'.repeat(photo.flags.rating)}</span>
          )}
          {photo.flags.color && <span className={`swatch ${photo.flags.color}`} />}
        </span>
      </div>
    </div>
  )
}

export function Compare(): React.JSX.Element | null {
  const { photos, focused, compareWith, activeSide, zoom, toggleZoom } = useLibrary()

  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragging = useRef<{ x: number; y: number } | null>(null)

  if (compareWith === null) return null
  const a = photos[compareWith]
  const b = photos[focused]
  if (!a || !b) return null

  const actual = zoom !== 'fit'

  return (
    <div
      className="compare"
      onPointerDown={(event) => {
        if (!actual) return
        dragging.current = { x: event.clientX - pan.x, y: event.clientY - pan.y }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const start = dragging.current
        if (!start) return
        // One pan for both sides: the whole point is comparing the same spot.
        setPan({ x: event.clientX - start.x, y: event.clientY - start.y })
      }}
      onPointerUp={() => {
        dragging.current = null
      }}
      onClick={() => {
        if (!dragging.current) {
          setPan({ x: 0, y: 0 })
          toggleZoom()
        }
      }}
    >
      <Side photo={a} active={activeSide === 'a'} label="A" zoom={zoom} pan={pan} />
      <Side photo={b} active={activeSide === 'b'} label="B" zoom={zoom} pan={pan} />

      <div className="hint-strip compare-hints">
        <KeyHints view="compare" />
      </div>
    </div>
  )
}
