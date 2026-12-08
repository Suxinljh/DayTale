import { z } from "zod";

/**
 * One budget for names and descriptions across both clients: a CJK character
 * costs 2 units and anything else costs 1, so "8 Chinese or 16 Latin characters"
 * is a single number the server can validate and the clients can truncate on.
 */
export const TITLE_MAX_UNITS = 16;
export const DESCRIPTION_MAX_UNITS = 200;

/** Full-width punctuation, CJK ideographs, Hangul and the emoji planes. */
const WIDE_CHAR =
  /[\u1100-\u115F\u2E80-\uA4CF\uA960-\uA97F\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]|[\u{1F300}-\u{1FAFF}]|[\u{20000}-\u{3FFFD}]/u;

export function displayLength(value: string): number {
  let units = 0;
  for (const char of value) {
    units += WIDE_CHAR.test(char) ? 2 : 1;
  }
  return units;
}

export function fitsDisplayLimit(value: string, maxUnits: number): boolean {
  return displayLength(value) <= maxUnits;
}

/** Drops the tail that would cross the budget; never splits a surrogate pair. */
export function truncateToDisplayLimit(value: string, maxUnits: number): string {
  let units = 0;
  let kept = "";
  for (const char of value) {
    const size = WIDE_CHAR.test(char) ? 2 : 1;
    if (units + size > maxUnits) break;
    units += size;
    kept += char;
  }
  return kept;
}

export function displayLimitMessage(label: string, maxUnits: number): string {
  return `${label}最多 ${maxUnits / 2} 个中文字符或 ${maxUnits} 个英文字符。`;
}

/** Trimmed label with the shared budget; `label` only shapes the message. */
export function limitedTextSchema(label: string, maxUnits: number) {
  return z
    .string()
    .trim()
    .refine(
      (value) => fitsDisplayLimit(value, maxUnits),
      displayLimitMessage(label, maxUnits),
    );
}
