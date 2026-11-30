/**
 * Strips for the citation odometer (CitationCount.astro). The real number is
 * text in the HTML; these strips are an aria-hidden decoration drawn with
 * `content: attr(data-roll)` and moved only with `transform`.
 *
 * For a formatted number ("179", "1,204", "12.345"), each character gets one
 * strip of cells, one cell per line:
 *  - digit i (counted from the left): a blank cell, then i full turns of 0-9,
 *    then 0 up to the digit. The leftmost strip starts at 1, so the number
 *    never shows a leading 0 while it rolls;
 *  - a separator: a blank cell, then the separator. It rolls in with the digit
 *    on its left.
 * `to` is the index of the last cell (the strip's final offset, in lines) and
 * `i` drives the duration, so the rightmost digit spins most and lands last.
 * Plain TypeScript with erasable types only: scripts/odometer.test.mjs imports it with Node.
 */
export interface RollStrip {
  /** Index of the final cell. */
  to: number;
  /** Index of the digit that sets the timing (separators use the digit on their left). */
  i: number;
  /** Cells separated by newlines; the first cell is blank. */
  roll: string;
}

export function rollStrips(formatted: string): RollStrip[] {
  const strips: RollStrip[] = [];
  let i = -1;
  for (const ch of formatted) {
    if (!/\d/.test(ch)) {
      strips.push({ to: 1, i: Math.max(i, 0), roll: `\n${ch}` });
      continue;
    }
    i += 1;
    const cells = [''];
    for (let turn = 0; turn < i; turn++) for (let k = 0; k <= 9; k++) cells.push(String(k));
    for (let k = i === 0 ? 1 : 0; k <= Number(ch); k++) cells.push(String(k));
    strips.push({ to: cells.length - 1, i, roll: cells.join('\n') });
  }
  return strips;
}

/** Start delay, base duration and per-digit increment of the roll (ms); see the CSS in CitationCount.astro. */
export const ROLL = { delay: 350, base: 900, step: 250 } as const;

/** When the last digit lands: the hand-off from the strips to the real text starts here. */
export const rollEnd = (digits: number): number => ROLL.delay + ROLL.base + ROLL.step * (digits - 1);
