/** A group as shown in "My groups". Mirrors the `groups` table plus a member count. */
export interface GroupSummary {
  id: string;
  name: string;
  course: string;
  /** ISO date `YYYY-MM-DD`, or null if the group hasn't set one. */
  examDate: string | null;
  memberCount: number;
}

export interface NewGroup {
  name: string;
  course: string;
  examDate: string | null;
  /** My display name inside the new group. */
  displayName: string;
}
