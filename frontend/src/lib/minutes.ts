// Minutes typed into the Create Room inputs. The input keeps the raw text while
// the user types; it is only turned into a number, and checked, when used. The
// backend accepts 60..3600 seconds (rooms.ts createRoom), so 1..60 minutes.
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 60;

// Keep only the digits, so letters, signs or decimals never reach the text.
export function onlyDigits(text: string): string {
  return text.replace(/\D/g, "");
}

// The whole number of minutes, or null if the text is empty or out of range.
export function parseMinutes(text: string, max = MAX_MINUTES): number | null {
  if (!/^\d+$/.test(text)) return null;
  const minutes = Number(text);
  return minutes >= MIN_MINUTES && minutes <= max ? minutes : null;
}

// The +/- buttons: start from what is typed (MIN_MINUTES when it is empty),
// move one minute and stay inside the range.
export function stepMinutes(
  text: string,
  delta: number,
  max = MAX_MINUTES,
): string {
  const current = /^\d+$/.test(text) ? Number(text) : MIN_MINUTES;
  return String(Math.min(max, Math.max(MIN_MINUTES, current + delta)));
}
