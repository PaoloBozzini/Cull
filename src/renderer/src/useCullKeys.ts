import { useEffect } from 'react'
import { actionForKey, isTypingTarget } from './keymap'
import { useLibrary } from './store'

/**
 * Binds the culling keymap at the window, so it works wherever focus happens to
 * be — the whole point is not having to click a photo before flagging it.
 */
export function useCullKeys(): void {
  const {
    moveFocus,
    applyFlags,
    applyColor,
    toggleView,
    exitLoupe,
    toggleZoom,
    zoomStep,
    toggleCompare,
    swapSide,
    toggleExif,
    toggleHistogram,
    toggleHints,
    openInLastEditor,
    openTags
  } = useLibrary()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      // Never steal a keystroke meant for a text field, and leave shortcuts
      // like Cmd-R alone.
      if (isTypingTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const action = actionForKey(event.key)
      if (!action) return

      event.preventDefault()
      switch (action.kind) {
        case 'move':
          moveFocus(action.delta)
          break
        case 'toggleView':
          toggleView()
          break
        case 'exitLoupe':
          exitLoupe()
          break
        case 'toggleZoom':
          toggleZoom()
          break
        case 'zoomStep':
          zoomStep(action.direction)
          break
        case 'color':
          void applyColor(action.color)
          break
        case 'toggleCompare':
          toggleCompare()
          break
        case 'swapSide':
          swapSide()
          break
        case 'toggleExif':
          toggleExif()
          break
        case 'toggleHistogram':
          toggleHistogram()
          break
        case 'toggleHints':
          toggleHints()
          break
        case 'openInEditor':
          void openInLastEditor()
          break
        case 'openTags':
          openTags()
          break
        case 'flags':
          void applyFlags(action.patch)
          break
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    moveFocus,
    applyFlags,
    applyColor,
    toggleView,
    exitLoupe,
    toggleZoom,
    zoomStep,
    toggleCompare,
    swapSide,
    toggleExif,
    toggleHistogram,
    toggleHints,
    openInLastEditor,
    openTags
  ])
}
