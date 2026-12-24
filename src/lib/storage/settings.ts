import { UserError } from '../errors';

export interface SpotifySession {
  accessToken: string;
  refreshToken: string;
  /** When the access token stops working (ms since epoch). */
  expiresAt: number;
  /** When the user approved the login. Refresh tokens die 6 months after this, however often they're used. */
  approvedAt: number;
  accountName: string;
  /** The permissions Spotify granted. Missing from logins made before this was kept. */
  scopes?: string[];
}

export interface Settings {
  spotifyClientId: string;
  setlistfmKey: string;
  spotify: SpotifySession | null;
  /** Keep settings after the tab closes. */
  remember: boolean;
}

const STORAGE_KEY = 'setlistify:settings';
const EMPTY: Settings = { spotifyClientId: '', setlistfmKey: '', spotify: null, remember: true };

let current: Settings | undefined;
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return (current ??= read());
}

/** Read again from storage, in case another tab changed something. */
export function reloadSettings(): Settings {
  current = read();
  for (const listener of listeners) listener();
  return current;
}

export function updateSettings(changes: Partial<Settings>): void {
  const before = getSettings();
  const next = { ...before, ...changes };
  // A login belongs to one client ID, so it can't outlive a change of ID.
  if (next.spotifyClientId !== before.spotifyClientId && !changes.spotify) next.spotify = null;

  const { remember, ...data } = next;
  (remember ? sessionStorage : localStorage).removeItem(STORAGE_KEY);
  (remember ? localStorage : sessionStorage).setItem(STORAGE_KEY, JSON.stringify(data));
  current = next;
  for (const listener of listeners) listener();
}

export function forgetSettings(): void {
  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  reloadSettings();
}

export function subscribeToSettings(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) reloadSettings();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The keys as a file's contents. Leaves out the Spotify login, which each browser gets for itself. */
export function exportKeys(): string {
  const { spotifyClientId, setlistfmKey } = getSettings();
  return JSON.stringify({ app: 'setlistify', version: 1, spotifyClientId, setlistfmKey }, null, 2);
}

export function parseExportedKeys(text: string): Pick<Settings, 'spotifyClientId' | 'setlistfmKey'> {
  const data = asRecord(parseJson(text));
  if (data?.app !== 'setlistify' || data.version !== 1) {
    throw new UserError("That file isn't a Setlistify settings file.");
  }
  return { spotifyClientId: asString(data.spotifyClientId), setlistfmKey: asString(data.setlistfmKey) };
}

function read(): Settings {
  const session = sessionStorage.getItem(STORAGE_KEY);
  const data = asRecord(parseJson(session ?? localStorage.getItem(STORAGE_KEY) ?? ''));
  if (!data) return EMPTY;
  return {
    spotifyClientId: asString(data.spotifyClientId),
    setlistfmKey: asString(data.setlistfmKey),
    spotify: (asRecord(data.spotify) as SpotifySession | null) ?? null,
    remember: session === null,
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
