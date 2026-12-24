/** A person in a group (a row of `members`). */
export interface Member {
  id: string;
  /** null for the made-up members of an example group: they have no login. */
  userId: string | null;
  displayName: string;
  /** True for a made-up member of an example group (read-only for everyone). */
  isExample?: boolean;
}

/** State of saving my own availability, shown next to the grid. */
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/** Live-update connection: off (not watching), connecting, live, or offline (will retry). */
export type LiveState = 'off' | 'connecting' | 'live' | 'offline';
