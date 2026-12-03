export type Timestamp = {
  // The timestamp's start and end in the text
  from: number;
  to: number;
  // The time it points to
  ms: number;
};

// A time such as "1:20", "01:20" or "1:02:03", not inside a longer word or
// number: matches "1:20" in "at 1:20.", but nothing in "1:205" or "a1:20"
const TIMESTAMP = /(?<![\w:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\w:])/g;

/**
 * Finds the timestamps in a text. The seconds, and the minutes of a time with
 * hours, must be 00 to 59.
 */
export function findTimestamps(text: string): Timestamp[] {
  const timestamps: Timestamp[] = [];

  for (const match of text.matchAll(TIMESTAMP)) {
    const [whole, first, second, third] = match;
    const [hours, minutes, seconds] =
      third === undefined
        ? [0, Number(first), Number(second)]
        : [Number(first), Number(second), Number(third)];
    if (seconds > 59 || (third !== undefined && minutes > 59)) continue;

    const from = match.index;
    timestamps.push({
      from,
      ms: ((hours * 60 + minutes) * 60 + seconds) * 1000,
      to: from + whole.length,
    });
  }

  return timestamps;
}
