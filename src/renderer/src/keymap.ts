import { COLOR_LABELS, type ColorLabel, type FlagPatch } from '@shared/library'

export type CullAction =
  | { kind: 'move'; delta: number }
  | { kind: 'flags'; patch: FlagPatch }
  | { kind: 'toggleView' }
  | { kind: 'exitLoupe' }
  | { kind: 'toggleZoom' }
  | { kind: 'zoomStep'; direction: 1 | -1 }
  | { kind: 'color'; color: ColorLabel }
  | { kind: 'toggleCompare' }
  | { kind: 'swapSide' }
  | { kind: 'toggleExif' }
  | { kind: 'toggleHistogram' }
  | { kind: 'toggleHints' }
  | { kind: 'openInEditor' }
  | { kind: 'openTags' }

/**
 * Photo Mechanic / Lightroom muscle memory:
 *
 *   arrows / space  navigate
 *   P               pick
 *   X               reject
 *   U or 0          clear the flag
 *   1-5             rating
 *
 *   Enter           grid <-> loupe
 *   Z               fit <-> 1:1
 *   + / -           zoom in and out a step
 *   6-9             colour label, pressing the same one again clears it
 *   C               2-up compare
 *   Tab             swap which side of a compare the keys apply to
 *   O               open in the last external editor used
 *   T               tag the photo
 *   I               EXIF overlay
 *   H               histogram
 *   ?               keyboard hints
 *   Escape          back to the grid
 *
 * Pure, so the mapping can be tested without a DOM.
 */
export function actionForKey(key: string): CullAction | null {
  switch (key) {
    case 'ArrowRight':
    case ' ':
      return { kind: 'move', delta: 1 }
    case 'ArrowLeft':
      return { kind: 'move', delta: -1 }

    case 'p':
    case 'P':
      return { kind: 'flags', patch: { pick: 'pick' } }
    case 'x':
    case 'X':
      return { kind: 'flags', patch: { pick: 'reject' } }

    // U and 0 clear the pick state. Rating is a separate axis and is left alone.
    case 'u':
    case 'U':
    case '0':
      return { kind: 'flags', patch: { pick: 'none' } }

    case 'Enter':
      return { kind: 'toggleView' }
    case 'Escape':
      return { kind: 'exitLoupe' }
    case 'z':
    case 'Z':
      return { kind: 'toggleZoom' }

    // = and - are the unshifted keys; + and _ are the same keys with shift.
    case '+':
    case '=':
      return { kind: 'zoomStep', direction: 1 }
    case '-':
    case '_':
      return { kind: 'zoomStep', direction: -1 }

    case '6':
    case '7':
    case '8':
    case '9': {
      const color = COLOR_LABELS[Number(key) - 6]
      return color ? { kind: 'color', color } : null
    }

    case '?':
      return { kind: 'toggleHints' }

    case 'o':
    case 'O':
      return { kind: 'openInEditor' }

    case 't':
    case 'T':
      return { kind: 'openTags' }

    case 'i':
    case 'I':
      return { kind: 'toggleExif' }
    case 'h':
    case 'H':
      return { kind: 'toggleHistogram' }

    case 'c':
    case 'C':
      return { kind: 'toggleCompare' }
    case 'Tab':
      return { kind: 'swapSide' }

    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
      return { kind: 'flags', patch: { rating: Number(key) } }

    default:
      return null
  }
}

/**
 * True when a keystroke belongs to whatever the user is typing in rather than
 * to culling.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}
