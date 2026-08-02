import { useEffect, useMemo, useRef, useState } from 'react'
import { cullUrl } from '@shared/protocol'
import type { PhotoExif } from '@shared/library'
import { createImageCache } from './imageCache'
import { KeyHints } from './KeyHints'
import { useLibrary } from './store'

/** One cache for the session, so arrowing back and forth stays warm. */
const cache = createImageCache()

function exifOf(json: string | null): PhotoExif | null {
  if (!json) return null
  try {
    return JSON.parse(json) as PhotoExif
  } catch {
    return null
  }
}

/** `f/4` · `1/250` · `ISO 400` — only the parts that are actually present. */
function exifLine(exif: PhotoExif | null): string {
  if (!exif) return ''
  return [
    exif.camera,
    exif.lens,
    exif.focalLength,
    exif.aperture ? `f/${exif.aperture}` : null,
    exif.shutter,
    exif.iso ? `ISO ${exif.iso}` : null
  ]
    .filter(Boolean)
    .join(' · ')
}

export function Loupe(): React.JSX.Element | null {
  const { photos, focused, view, zoom, toggleZoom, setZoom, exitLoupe } = useLibrary()
  const photo = photos[focused]

  const dragging = useRef<{ x: number; y: number } | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)

  // The pan carries the photo and zoom it belongs to, so a new photo is centred
  // rather than parked wherever the last one was dragged to. Derived rather
  // than reset in an effect, which would cascade an extra render per photo.
  const panKey = `${photo?.id ?? 'none'}:${zoom}`
  const [stored, setStored] = useState({ key: panKey, x: 0, y: 0 })
  const pan = stored.key === panKey ? stored : { key: panKey, x: 0, y: 0 }
  const setPan = (next: { x: number; y: number }): void => setStored({ key: panKey, ...next })

  const urls = useMemo(() => photos.map((entry) => cullUrl(entry.jpgPath)), [photos])

  // Keep the neighbours decoded so arrowing never lands on a blank frame.
  useEffect(() => {
    if (view === 'loupe' && focused >= 0) cache.warmAround(urls, focused)
  }, [urls, focused, view])

  /**
   * Switching to 1:1 from a click zooms toward the point clicked, so the
   * detail under the cursor stays under the cursor.
   */
  function zoomToPoint(clientX: number, clientY: number): void {
    const frame = frameRef.current
    if (!frame) {
      toggleZoom()
      return
    }

    if (zoom === 'actual') {
      setZoom('fit')
      return
    }

    // Offset so the point under the cursor stays under the cursor.
    const box = frame.getBoundingClientRect()
    setStored({
      key: `${photo?.id ?? 'none'}:actual`,
      x: box.left + box.width / 2 - clientX,
      y: box.top + box.height / 2 - clientY
    })
    setZoom('actual')
  }

  if (view !== 'loupe' || !photo) return null

  const exif = exifOf(photo.exifJson)
  const actual = zoom === 'actual'

  return (
    <div
      className="loupe"
      ref={frameRef}
      onDoubleClick={() => exitLoupe()}
      onPointerDown={(event) => {
        if (!actual) return
        dragging.current = { x: event.clientX - pan.x, y: event.clientY - pan.y }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const start = dragging.current
        if (!start) return
        setPan({ x: event.clientX - start.x, y: event.clientY - start.y })
      }}
      onPointerUp={() => {
        dragging.current = null
      }}
      onClick={(event) => {
        if (dragging.current) return
        zoomToPoint(event.clientX, event.clientY)
      }}
    >
      <img
        className={actual ? 'actual' : 'fit'}
        src={cullUrl(photo.jpgPath)}
        alt={photo.stem}
        draggable={false}
        style={
          actual
            ? {
                transform: `translate(${pan.x}px, ${pan.y}px)`,
                // One image pixel per *device* pixel. Without dividing by the
                // ratio, 1:1 on a Retina display would show the image at half
                // its real resolution.
                width: photo.width ? `${photo.width / window.devicePixelRatio}px` : undefined
              }
            : undefined
        }
      />

      <div className="hint-strip">
        <KeyHints view="loupe" />
      </div>

      <div className="loupe-bar">
        <span className="stem">{photo.stem}</span>
        <span className="path">{photo.day}</span>
        {exifLine(exif) && <span className="path">{exifLine(exif)}</span>}

        <span className="marks">
          {photo.flags.pick === 'pick' && <span className="badge pick">✓</span>}
          {photo.flags.pick === 'reject' && <span className="badge reject">✕</span>}
          {photo.flags.rating > 0 && (
            <span className="rating">{'★'.repeat(photo.flags.rating)}</span>
          )}
          {!photo.rawPath && <span className="norawtag">no RAW</span>}
        </span>

        <span className="count">
          {focused + 1} / {photos.length}
        </span>
        <span className="zoomlabel">{actual ? '1:1' : 'fit'}</span>
      </div>
    </div>
  )
}
