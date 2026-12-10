/**
 * TripQuest: storage keys.
 *
 * Every key the app saves in the browser, in one place. The site shares its origin
 * (nitzanm23.github.io) with my other projects, so each key starts with the project name and
 * ends with a version, following the name:key:version convention. Bump v1 if a saved shape changes.
 */

export const STORAGE_KEYS = {
  /** The logical workspace key, which scopedStorage() maps to the signed-in owner's key. */
  workspace: "tripquest:workspace:v1",
  accounts: "tripquest:accounts:v1",
  session: "tripquest:session:v1",
  theme: "tripquest:theme:v1",
} as const;

/** The real workspace key of one local account, or of the guest workspace. */
export const userWorkspaceKey = (id: string): string =>
  `tripquest:user:${id}:workspace:v1`;

/** A saved forecast, used as a labeled fallback when the network is unavailable. */
export const weatherCacheKey = (latitude: number, longitude: number): string =>
  `tripquest:weather:${latitude.toFixed(3)},${longitude.toFixed(3)}:v1`;

/** A saved exchange rate, used the same way. */
export const rateCacheKey = (from: string, to: string): string =>
  `tripquest:rate:${from}:${to}:v1`;
