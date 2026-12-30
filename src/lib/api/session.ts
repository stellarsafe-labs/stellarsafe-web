/**
 * API session obtained by signing a challenge with the wallet. It can only read and write
 * descriptions and notification settings, never move funds. Kept in sessionStorage so it dies
 * with the tab; never in localStorage.
 */
const KEY = "stellarsafe:api-session:v2";

export interface ApiSession {
  address: string;
  accessToken: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
}

let current: ApiSession | null = null;

function load(): ApiSession | null {
  if (current || typeof window === "undefined") return current;
  try {
    current = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as ApiSession | null;
  } catch {
    current = null;
  }
  return current;
}

/** The session, if it is still usable: its access token is valid or can be refreshed. */
export function getSession(address?: string | null): ApiSession | null {
  const session = load();
  if (!session || session.refreshExpiresAt <= Date.now()) return null;
  if (address && session.address !== address) return null;
  return session;
}

export function setSession(session: ApiSession | null) {
  current = session;
  if (typeof window === "undefined") return;
  if (session) window.sessionStorage.setItem(KEY, JSON.stringify(session));
  else window.sessionStorage.removeItem(KEY);
}
