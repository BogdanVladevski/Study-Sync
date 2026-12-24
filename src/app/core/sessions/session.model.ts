/** A confirmed study session (a row of `sessions`). */
export interface Session {
  id: string;
  groupId: string;
  /** ISO timestamp (UTC). */
  startTime: string;
  durationMinutes: number;
  topic: string;
  location: string;
  /** auth user id of whoever scheduled it; only they can delete it (RLS). */
  createdBy: string;
}

export interface NewSession {
  groupId: string;
  start: Date;
  durationMinutes: number;
  topic: string;
  location: string;
}
