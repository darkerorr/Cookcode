/** JSON helpers for TEXT columns. Corrupt values fall back instead of crashing the UI. */
export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export const toJson = (value: unknown): string => JSON.stringify(value ?? null);

export const bool = (value: unknown): boolean => value === 1 || value === '1' || value === true;

export const optStr = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

export const optNum = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;
