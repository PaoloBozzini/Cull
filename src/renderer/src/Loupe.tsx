import { useEffect, useMemo, useRef, useState } from 'react'
import { cullUrl } from '@shared/protocol'
import type { PhotoExif } from '@shared/library'
import { createImageCache } from './imageCache'
import { KeyHints } from './KeyHints'
import { clampZoom, useLibrary } from './store'

/** One cache for the session, so arrowing back and forth stays warm. */
const cache = createImageCache()

/** Height of `.loupe-bar`, which the fitted size leaves room for. */
const BAR = 36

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

/** `fit`, `1:1`, or a percentage of one image pixel per device pixel. */
function zoomLabel(zoom: 'fit' | number): string {
  if (zoom === 'fit') return 'fit'
  if (Math.abs(zoom - 1) < 0.01) return '1:1'
  return `${Math.round(zoom * 100)}%`
}

export function Loupe(): React.JSX.Element | null {
  const { photos, focused, view, zoom, fitScale, setZoom, setFitScale, exitLoupe, openMenu } =
    useLibrary()
  const photo = photos[focused]

  const dragging = useRef<{ x: number; y: number } | null>(null)
  const panned = useRef(false)
  const frameRef = useRef<HTMLDivElement>(null)

  // The pan carries the photo it belongs to, so a new photo is centred rather
  // than parked wherever the last one was dragged to. Derived rather than reset
  // in an effect, which would cascade an extra render per photo.
  const panKey = photo?.id ?? 'none'
  const [stored, setStored] = useState({ key: panKey, x: 0, y: 0 })
  const pan = stored.key === panKey ? stored : { key: panKey, x: 0, y: 0 }
  const setPan = (next: { x: number; y: number }): void => setStored({ key: panKey, ...next })

  /**
   * Wheel events arrive faster than React re-renders, so a burst has to build on
   * the pan the last event left rather than on the one this render closed over.
   */
  function movePan(from: (previous: { x: number; y: number }) => { x: number; y: number }): void {
    setStored((previous) => ({
      key: panKey,
      ...from(previous.key === panKey ? previous : { x: 0, y: 0 })
    }))
  }

  const urls = useMemo(() => photos.map((entry) => cullUrl(entry.jpgPath)), [photos])

  // Keep the neighbours decoded so arrowing never lands on a blank frame.
  useEffect(() => {
    if (view === 'loupe' && focused >= 0) cache.warmAround(urls, focused)
  }, [urls, focused, view])

  // What `fit` works out to for this photo in this window, so a zoom step or a
  // pinch has somewhere to start from and something to stop at.
  const width = photo?.width
  const height = photo?.height
  useEffect(() => {
    const frame = frameRef.current
    if (!frame || !width || !height) return

    function measure(): void {
      const box = frame!.getBoundingClientRect()
      const base = { x: width! / window.devicePixelRatio, y: height! / window.devicePixelRatio }
      // Mirrors the CSS: contained, and never blown up past its own pixels.
      setFitScale(Math.min(box.width / base.x, (box.height - BAR) / base.y, 1))
    }

    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [width, height, view, setFitScale])

  /**
   * Zoom so whatever sits under (clientX, clientY) stays under it. The image is
   * centred in the frame, so a point's offset from the centre scales with it.
   */
  function zoomAt(next: number, clientX: number, clientY: number): void {
    const frame = frameRef.current
    if (!frame) return

    // Read through the store rather than the render, for the same reason movePan
    // does: a pinch fires several times per frame.
    const current = useLibrary.getState()
    const clamped = clampZoom(next, current.fitScale)
    if (clamped === 'fit') {
      setPan({ x: 0, y: 0 })
      setZoom('fit')
      return
    }

    const from = current.zoom === 'fit' ? current.fitScale : current.zoom
    const box = frame.getBoundingClientRect()
    const dx = clientX - (box.left + box.width / 2)
    const dy = clientY - (box.top + box.height / 2)
    movePan((previous) => ({
      x: dx - ((dx - previous.x) * clamped) / from,
      y: dy - ((dy - previous.y) * clamped) / from
    }))
    setZoom(clamped)
  }

  // Trackpad pinch arrives as a ctrl-wheel, and needs a non-passive listener to
  // stop Electron from zooming the whole window instead.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return

    function onWheel(event: WheelEvent): void {
      const state = useLibrary.getState()
      const from = state.zoom === 'fit' ? state.fitScale : state.zoom

      if (event.ctrlKey || event.metaKey) {
        event.preventDefault()
        zoomAt(from * Math.exp(-event.deltaY / 100), event.clientX, event.clientY)
        return
      }

      // Plain two-finger scroll pans, which is only meaningful once zoomed in.
      if (state.zoom === 'fit') return
      event.preventDefault()
      movePan((previous) => ({ x: previous.x - event.deltaX, y: previous.y - event.deltaY }))
    }

    frame.addEventListener('wheel', onWheel, { passive: false })
    return () => frame.removeEventListener('wheel', onWheel)
  })

  if (view !== 'loupe' || !photo) return null

  const exif = exifOf(photo.exifJson)
  const actual = zoom !== 'fit'

  return (
    <div
      className="loupe"
      ref={frameRef}
      onDoubleClick={() => exitLoupe()}
      onContextMenu={(event) => {
        event.preventDefault()
        openMenu(event.clientX, event.clientY)
      }}
      onPointerDown={(event) => {
        panned.current = false
        if (!actual) return
        dragging.current = { x: event.clientX - pan.x, y: event.clientY - pan.y }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const start = dragging.current
        if (!start) return
        panned.current = true
        setPan({ x: event.clientX - start.x, y: event.clientY - start.y })
      }}
      onPointerUp={() => {
        dragging.current = null
      }}
      onClick={(event) => {
        // The click that ends a pan is not a request to zoom out.
        if (panned.current) return
        // A click is the coarse control: straight to 1:1, or straight back.
        zoomAt(actual ? fitScale : 1, event.clientX, event.clientY)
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
                transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px)`,
                // One image pixel per *device* pixel at 1:1. Without dividing by
                // the ratio, 1:1 on a Retina display would show the image at
                // half its real resolution.
                width: photo.width
                  ? `${(photo.width * zoom) / window.devicePixelRatio}px`
                  : undefined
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
        <span className="zoomlabel">{zoomLabel(zoom)}</span>
      </div>
    </div>
  )
}
