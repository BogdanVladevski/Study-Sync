/** A person in a group (a row of `members`). */
export interface Member {
  id: string;
  userId: string;
  displayName: string;
}

/** State of saving my own availability, shown next to the grid. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
