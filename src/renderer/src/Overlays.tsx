import { useEffect, useRef, useState } from 'react'
import { HISTOGRAM_BINS, peakOf, type Histogram } from '@shared/histogram'
import type { PhotoExif, PhotoWithFlags } from '@shared/library'
import { useLibrary } from './store'

const CHANNELS = [
  { key: 'red', stroke: 'rgb(220 90 90 / 85%)' },
  { key: 'green', stroke: 'rgb(95 175 106 / 85%)' },
  { key: 'blue', stroke: 'rgb(90 143 208 / 85%)' },
  { key: 'luma', stroke: 'rgb(232 232 232 / 90%)' }
] as const

function draw(canvas: HTMLCanvasElement, histogram: Histogram): void {
  const context = canvas.getContext('2d')
  if (!context) return

  const { width, height } = canvas
  context.clearRect(0, 0, width, height)
  // Shared vertical scale, so the channels stay comparable to each other.
  const peak = peakOf(histogram)

  for (const { key, stroke } of CHANNELS) {
    const bins = histogram[key]
    context.beginPath()
    context.moveTo(0, height)
    for (let bin = 0; bin < HISTOGRAM_BINS; bin += 1) {
      const x = (bin / (HISTOGRAM_BINS - 1)) * width
      const y = height - ((bins[bin] ?? 0) / peak) * height
      context.lineTo(x, y)
    }
    context.lineTo(width, height)
    context.strokeStyle = stroke
    context.lineWidth = key === 'luma' ? 1.5 : 1
    context.stroke()
  }
}

export function HistogramPanel({ photo }: { photo: PhotoWithFlags }): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The result carries the photo it belongs to, so switching photo shows
  // "reading" without a setState in the effect body cascading a render.
  const [stored, setStored] = useState<{ photoId: number; data: Histogram } | null>(null)
  const histogram = stored?.photoId === photo.id ? stored.data : null

  useEffect(() => {
    let cancelled = false
    void window.cull.histogram(photo.id).then((data) => {
      // A slower earlier photo must not draw over a newer one.
      if (!cancelled) setStored({ photoId: photo.id, data })
    })
    return () => {
      cancelled = true
    }
  }, [photo.id])

  useEffect(() => {
    if (canvasRef.current && histogram) draw(canvasRef.current, histogram)
  }, [histogram])

  return (
    <div className="panel histogram">
      <canvas ref={canvasRef} width={256} height={110} />
      {!histogram && <span className="path">reading…</span>}
    </div>
  )
}

function exifOf(json: string | null): PhotoExif | null {
  if (!json) return null
  try {
    return JSON.parse(json) as PhotoExif
  } catch {
    return null
  }
}

export function ExifPanel({ photo }: { photo: PhotoWithFlags }): React.JSX.Element {
  const [stored, setStored] = useState<{ photoId: number; tags: Record<string, string> } | null>(
    null
  )
  const [expanded, setExpanded] = useState(false)
  const full = stored?.photoId === photo.id ? stored.tags : null

  // The curated fields come from the database. The full dump is only read when
  // it is actually opened, and only for the photo being looked at.
  useEffect(() => {
    if (!expanded) return

    let cancelled = false
    void window.cull.fullExif(photo.id).then((tags) => {
      if (!cancelled) setStored({ photoId: photo.id, tags })
    })
    return () => {
      cancelled = true
    }
  }, [photo.id, expanded])

  const summary = exifOf(photo.exifJson)
  const rows: [string, string][] = summary
    ? (
        [
          ['Camera', summary.camera],
          ['Lens', summary.lens],
          ['Focal length', summary.focalLength],
          ['Aperture', summary.aperture ? `f/${summary.aperture}` : null],
          ['Shutter', summary.shutter],
          ['ISO', summary.iso ? String(summary.iso) : null],
          ['Taken', summary.dateTimeOriginal]
        ] as [string, string | null][]
      ).filter((entry): entry is [string, string] => entry[1] !== null)
    : []

  return (
    <div className="panel exif">
      <dl>
        {rows.length === 0 && <span className="path">no EXIF recorded</span>}
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}

        {/* Read-only here; T is what edits them. */}
        {photo.tags.length > 0 && (
          <div>
            <dt>Tags</dt>
            <dd>{photo.tags.join(', ')}</dd>
          </div>
        )}
      </dl>

      <button type="button" className="chip" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Hide all tags' : 'All tags…'}
      </button>

      {expanded && (
        <dl className="full">
          {full === null && <span className="path">reading…</span>}
          {full !== null &&
            Object.entries(full).map(([tag, value]) => (
              <div key={tag}>
                <dt>{tag}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      )}
    </div>
  )
}

/** The stack shown over the loupe, driven by the two toggles. */
export function Overlays(): React.JSX.Element | null {
  const { photos, focused, view, showExif, showHistogram } = useLibrary()
  const photo = photos[focused]

  if (view !== 'loupe' || !photo) return null
  if (!showExif && !showHistogram) return null

  return (
    <div className="overlays">
      {showHistogram && <HistogramPanel photo={photo} />}
      {showExif && <ExifPanel photo={photo} />}
    </div>
  )
}
