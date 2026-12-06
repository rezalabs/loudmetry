const MINUS = '−';

/** Formats seconds as m:ss, or h:mm:ss from one hour up. */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Formats a level for display with a typographic minus sign. Silence and fully
 * gated measurements are -Infinity and display as minus infinity.
 */
export function formatLevel(value: number, decimals: number): string {
  if (value === -Infinity) return `${MINUS}∞`;
  const text = Math.abs(value).toFixed(decimals);
  return value < 0 && Number(text) !== 0 ? `${MINUS}${text}` : text;
}
