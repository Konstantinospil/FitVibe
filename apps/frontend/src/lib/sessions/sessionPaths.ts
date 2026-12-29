/** Where one workout is shown and corrected, and the cache entry both pages share. */
export const sessionPath = (sessionId: string) => `/sessions/${sessionId}`;

export const correctSessionPath = (sessionId: string) => `${sessionPath(sessionId)}/correct`;

export const sessionQueryKey = (sessionId: string | undefined) =>
  ["session-detail", sessionId] as const;
