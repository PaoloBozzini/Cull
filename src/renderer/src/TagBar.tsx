import { useEffect, useRef, useState } from 'react'
import { useActivePhoto, useLibrary } from './store'

/** Enough to pick from without covering the photo being tagged. */
const MAX_SUGGESTIONS = 6

/**
 * Tags already in the library that continue what is being typed, minus the
 * ones this photo has. Prefix matches lead — typing "por" is looking for
 * "portrait", not "unsupported" — but a mid-word match still shows up.
 */
export function suggest(typed: string, known: string[], had: string[]): string[] {
  const needle = typed.trim().toLowerCase()
  if (needle === '') return []

  const taken = new Set(had.map((tag) => tag.toLowerCase()))
  const matches = known.filter(
    (tag) => !taken.has(tag.toLowerCase()) && tag.toLowerCase().includes(needle)
  )

  return matches
    .sort((a, b) => {
      const byPrefix =
        Number(b.toLowerCase().startsWith(needle)) - Number(a.toLowerCase().startsWith(needle))
      return byPrefix !== 0 ? byPrefix : a.localeCompare(b)
    })
    .slice(0, MAX_SUGGESTIONS)
}

/**
 * The tag entry bar, opened with T over whichever photo the keys are on.
 *
 * It is a text field, so the culling keymap stands down while it is open —
 * `isTypingTarget` already sees to that — and every key here means what it
 * means in a text field.
 */
export function TagBar(): React.JSX.Element | null {
  const { tagging, libraryTags, closeTags, addTag, removeTag } = useLibrary()
  const photo = useActivePhoto()
  const inputRef = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')

  // Opening the bar is the whole gesture: it has to be ready to type into.
  useEffect(() => {
    if (tagging) inputRef.current?.focus()
  }, [tagging])

  if (!tagging || !photo) return null

  const suggestions = suggest(typed, libraryTags, photo.tags)

  async function commit(tag: string): Promise<void> {
    setTyped('')
    await addTag(tag)
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    // Stop every key here from reaching the window-level cull keymap.
    event.stopPropagation()

    switch (event.key) {
      case 'Enter':
      case ',': {
        event.preventDefault()
        // Enter on an empty field is "done", which is the same as Escape.
        if (typed.trim() === '') closeTags()
        else void commit(suggestions[0] ?? typed)
        break
      }

      case 'Escape':
        event.preventDefault()
        closeTags()
        break

      // Backspace in an empty field takes back the last tag, which is what
      // every other tag field does.
      case 'Backspace': {
        const last = photo?.tags.at(-1)
        if (typed === '' && last) {
          event.preventDefault()
          void removeTag(last)
        }
        break
      }
    }
  }

  return (
    <div className="tagbar">
      <div className="chips">
        {photo.tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="chip tag"
            title={`Remove ${tag}`}
            // Keep the field focused: blur closes the bar, and a closed bar
            // never sees the click.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void removeTag(tag)}
          >
            {tag} <span aria-hidden="true">×</span>
          </button>
        ))}
        {photo.tags.length === 0 && <span className="path">no tags yet</span>}
      </div>

      <input
        ref={inputRef}
        type="text"
        value={typed}
        placeholder="tag, then Enter"
        aria-label="Add a tag"
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={closeTags}
      />

      {suggestions.length > 0 && (
        <div className="suggestions">
          {suggestions.map((tag) => (
            <button
              key={tag}
              type="button"
              className="chip"
              // The field loses focus before a click lands, and blur closes
              // the bar; taking the mousedown instead keeps the click alive.
              onMouseDown={(event) => {
                event.preventDefault()
                void commit(tag)
              }}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
