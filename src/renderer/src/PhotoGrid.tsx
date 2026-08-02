import { useEffect, useRef } from 'react'
import { cullUrl } from '@shared/protocol'
import type { PhotoWithFlags } from '@shared/library'
import { useLibrary } from './store'

const PICK_BADGE: Record<PhotoWithFlags['flags']['pick'], string | null> = {
  none: null,
  pick: '✓',
  reject: '✕'
}

function Cell({
  photo,
  isFocused,
  onFocus
}: {
  photo: PhotoWithFlags
  isFocused: boolean
  onFocus: () => void
}): React.JSX.Element {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    // Arrowing past the fold has to bring the cell with it.
    if (isFocused) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [isFocused])

  const badge = PICK_BADGE[photo.flags.pick]

  return (
    <figure
      ref={ref}
      className={`cell pick-${photo.flags.pick}${isFocused ? ' focused' : ''}`}
      onClick={onFocus}
    >
      {photo.missingAt ? (
        <div className="missing gone">file missing</div>
      ) : photo.lowresPath ? (
        // The proxy, not the full-res JPG — that is what JPG_lowres is for.
        <img src={cullUrl(photo.lowresPath)} alt={photo.stem} loading="lazy" decoding="async" />
      ) : (
        <div className="missing">no proxy</div>
      )}

      <figcaption>
        <span className="stem">{photo.stem}</span>
        <span className="marks">
          {badge && <span className={`badge ${photo.flags.pick}`}>{badge}</span>}
          {photo.flags.rating > 0 && (
            <span className="rating">{'★'.repeat(photo.flags.rating)}</span>
          )}
          {!photo.rawPath && <span className="norawtag">no RAW</span>}
          {photo.missingAt && <span className="gonetag">gone</span>}
        </span>
      </figcaption>
    </figure>
  )
}

export function PhotoGrid(): React.JSX.Element {
  const { library, selectedDay, photos, focused, loadingPhotos, focus } = useLibrary()

  if (!library) {
    return <p className="empty">Open a library to get started.</p>
  }
  if (!selectedDay) {
    return <p className="empty">Nothing imported yet. Import a card to begin.</p>
  }
  if (loadingPhotos && photos.length === 0) {
    return <p className="empty">Loading…</p>
  }
  if (photos.length === 0) {
    return <p className="empty">No photos in {selectedDay}.</p>
  }

  return (
    <div className="grid">
      {photos.map((photo, index) => (
        <Cell
          key={photo.id}
          photo={photo}
          isFocused={index === focused}
          onFocus={() => focus(index)}
        />
      ))}
    </div>
  )
}
