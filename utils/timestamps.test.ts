import { describe, expect, it } from "vitest";

import { findTimestamps } from "@/utils/timestamps";

// The text and time of each timestamp found
function found(text: string) {
  return findTimestamps(text).map(({ from, ms, to }) => [text.slice(from, to), ms]);
}

describe("findTimestamps", () => {
  it("finds minutes and seconds", () => {
    expect(found("Vocal comes in late at 1:20.")).toEqual([["1:20", 80_000]]);
  });

  it("finds minutes with a leading zero", () => {
    expect(found("01:05")).toEqual([["01:05", 65_000]]);
  });

  it("finds hours, minutes and seconds", () => {
    expect(found("Ends at 1:02:03")).toEqual([["1:02:03", 3_723_000]]);
  });

  it("finds each timestamp in a text", () => {
    expect(found("From 0:30 to 0:45, and again at 2:10")).toEqual([
      ["0:30", 30_000],
      ["0:45", 45_000],
      ["2:10", 130_000],
    ]);
  });

  it("finds a timestamp inside brackets or parentheses", () => {
    expect(found("[1:20] the hook (2:05)")).toEqual([
      ["1:20", 80_000],
      ["2:05", 125_000],
    ]);
  });

  it.each([
    ["seconds over 59", "1:60"],
    ["minutes over 59 in a time with hours", "1:60:00"],
    ["one digit of seconds", "1:2"],
    ["three digits of seconds", "1:205"],
    ["three digits before the colon", "100:20"],
    ["letters before it", "a1:20"],
    ["letters after it", "1:20am"],
    ["four parts", "1:20:30:40"],
    ["a ratio", "Mix it 3:2"],
  ])("finds nothing with %s", (_, text) => {
    expect(found(text)).toEqual([]);
  });
});
