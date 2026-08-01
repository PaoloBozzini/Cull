import { useEffect } from 'react'
import { actionForKey, isTypingTarget } from './keymap'
import { useLibrary } from './store'

/**
 * Binds the culling keymap at the window, so it works wherever focus happens to
 * be — the whole point is not having to click a photo before flagging it.
 */
export function useCullKeys(): void {
  const { moveFocus, applyFlags } = useLibrary()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      // Never steal a keystroke meant for a text field, and leave shortcuts
      // like Cmd-R alone.
      if (isTypingTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const action = actionForKey(event.key)
      if (!action) return

      event.preventDefault()
      if (action.kind === 'move') moveFocus(action.delta)
      else void applyFlags(action.patch)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [moveFocus, applyFlags])
}
