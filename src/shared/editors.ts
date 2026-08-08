/** An external app the user added to the "Open with" menu. */
export interface Editor {
  /** Shown in the menu: the app's filename without its extension. */
  name: string
  /** Absolute path to the app bundle (macOS) or executable. */
  path: string
}
