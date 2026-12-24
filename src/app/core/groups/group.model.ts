/** A group as shown in "My groups". Mirrors the `groups` table plus a member count. */
export interface GroupSummary {
  id: string;
  name: string;
  course: string;
  /** ISO date `YYYY-MM-DD`, or null if the group hasn't set one. */
  examDate: string | null;
  memberCount: number;
  /** The visitor's own "Example Group" with made-up members. */
  isExample?: boolean;
}

export interface NewGroup {
  name: string;
  course: string;
  examDate: string | null;
  /** My display name inside the new group. */
  displayName: string;
}

/** Full details of one group, for the group page. */
export interface GroupDetails {
  id: string;
  name: string;
  course: string;
  examDate: string | null;
  inviteCode: string;
  isExample?: boolean;
}

/** Thrown by GroupService.join() when no group has that invite code. */
export class InvalidInviteError extends Error {
  constructor() {
    super('Invalid invite code');
  }
}
