/** Types for sending a library's rejects to the Trash. */

import type { ImportFailure } from './import'

export interface RejectsSummary {
  /** Photos hidden from the library. Their flags are kept. */
  photos: number
  /** Originals moved to the system Trash — JPGs plus the RAWs beside them. */
  trashed: number
  /** Photos whose files were already gone; the row was hidden anyway. */
  alreadyGone: number
  failures: ImportFailure[]
}
