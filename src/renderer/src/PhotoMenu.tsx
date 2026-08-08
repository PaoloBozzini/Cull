import { useEffect } from 'react'
import { COLOR_LABELS } from '@shared/library'
import { useActivePhoto, useLibrary } from './store'

/** Must match the CSS; the placement below cannot read it back before layout. */
const MENU_WIDTH = 208
const MENU_MARGIN = 8
const RATINGS = [1, 2, 3, 4, 5]

/** Three flag rows, one row per app plus two, and the padding around them. */
function estimateHeight(editorCount: number): number {
  return 3 * 30 + (editorCount + 2) * 28 + 24
}

/** Opens where the pointer is, unless that would push it off the window. */
function place(at: { x: number; y: number }, height: number): { left: number; top: number } {
  return {
    left: Math.min(at.x, window.innerWidth - MENU_WIDTH - MENU_MARGIN),
    top: Math.min(at.y, window.innerHeight - height - MENU_MARGIN)
  }
}

/**
 * Everything the keys do, on the photo the keys act on: flags, rating, colour
 * and the external editors. Rendered once at the app level rather than per
 * cell, because the grid mounts only a slice of the day and the loupe raises
 * the same menu.
 */
export function PhotoMenu(): React.JSX.Element | null {
  const { menuAt, editors, openWith, addEditor, closeMenu, applyFlags, applyColor } = useLibrary()
  const photo = useActivePhoto()

  // Escape closes the menu rather than leaving the loupe, so the capture phase
  // takes the key before the culling keymap on the window sees it.
  useEffect(() => {
    if (!menuAt) return

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      closeMenu()
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('pointerdown', closeMenu)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('pointerdown', closeMenu)
    }
  }, [menuAt, closeMenu])

  if (!menuAt || !photo) return null

  const flags = photo.flags

  /** Every item closes the menu, so all of them go through here. */
  function run(action: Promise<void>): void {
    closeMenu()
    void action
  }

  async function addAndOpen(): Promise<void> {
    closeMenu()
    const added = await addEditor()
    if (added) await openWith(added.path)
  }

  return (
    <div
      className="menu"
      style={place(menuAt, estimateHeight(editors.length))}
      // The press that picks an item must not reach the close-on-outside handler,
      // which would unmount the button before its click landed.
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="menu-row">
        <button
          type="button"
          title="Pick (P)"
          className={flags.pick === 'pick' ? 'on' : undefined}
          onClick={() => run(applyFlags({ pick: 'pick' }))}
        >
          ✓ pick
        </button>
        <button
          type="button"
          title="Reject (X)"
          className={flags.pick === 'reject' ? 'on' : undefined}
          onClick={() => run(applyFlags({ pick: 'reject' }))}
        >
          ✕ reject
        </button>
        <button type="button" title="Clear (U)" onClick={() => run(applyFlags({ pick: 'none' }))}>
          ↺ clear
        </button>
      </div>

      <div className="menu-row stars">
        {RATINGS.map((rating) => (
          <button
            key={rating}
            type="button"
            title={`${rating} star${rating === 1 ? '' : 's'} (${rating})`}
            aria-label={`Rate ${rating}`}
            // Clicking the rating a photo already has clears it, the same way
            // pressing a colour key twice does.
            onClick={() => run(applyFlags({ rating: flags.rating === rating ? 0 : rating }))}
          >
            {rating <= flags.rating ? '★' : '☆'}
          </button>
        ))}
      </div>

      <div className="menu-row swatches">
        {COLOR_LABELS.map((color, index) => (
          <button
            key={color}
            type="button"
            title={`Colour: ${color} (${index + 6})`}
            aria-label={`Colour: ${color}`}
            className={flags.color === color ? 'on' : undefined}
            onClick={() => run(applyColor(color))}
          >
            <span className={`swatch ${color}`} />
          </button>
        ))}
        <button
          type="button"
          title="No colour"
          aria-label="No colour"
          className="no-color"
          onClick={() => run(applyFlags({ color: null }))}
        >
          ⊘
        </button>
      </div>

      <div className="menu-apps">
        {editors.map((editor) => (
          <button key={editor.path} type="button" onClick={() => void openWith(editor.path)}>
            {editor.name}
          </button>
        ))}
        <button type="button" onClick={() => void openWith(null)}>
          Default app
        </button>
        <button type="button" className="add" onClick={() => void addAndOpen()}>
          Add app…
        </button>
      </div>
    </div>
  )
}
