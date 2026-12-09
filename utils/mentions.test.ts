import { describe, expect, it } from "vitest";

import { findMentions, formatMention, mentionsAccount, readMentionAt } from "@/utils/mentions";

const SAM = "dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc";
const ALEX = "dbid:AAB_x-2";

describe("formatMention", () => {
  it("makes a token with the name and account id", () => {
    expect(formatMention("Sam Lee", SAM)).toBe(`@[Sam Lee](${SAM})`);
  });

  it("keeps the token valid for a name with brackets or a line break", () => {
    const token = formatMention("Sam [Bass]\nLee", SAM);

    expect(token).toBe(`@[Sam (Bass) Lee](${SAM})`);
    expect(findMentions(token)).toHaveLength(1);
  });
});

describe("findMentions", () => {
  it("finds each tag with its position", () => {
    const text = `Ask @[Sam Lee](${SAM}) and @[Alex](${ALEX}) about the bridge.`;

    const mentions = findMentions(text);

    expect(mentions).toEqual([
      { accountId: SAM, from: 4, name: "Sam Lee", to: 4 + formatMention("Sam Lee", SAM).length },
      expect.objectContaining({ accountId: ALEX, name: "Alex" }),
    ]);
    expect(text.slice(mentions[1].from, mentions[1].to)).toBe(`@[Alex](${ALEX})`);
  });

  it("skips markdown links and tokens without an account id", () => {
    const text = "See [the demo](https://example.com), @[Sam](sam), and @Sam.";

    expect(findMentions(text)).toEqual([]);
  });

  it("finds nothing in empty text", () => {
    expect(findMentions("")).toEqual([]);
  });
});

describe("readMentionAt", () => {
  const text = `Ask @[Sam Lee](${SAM}) now`;

  it("reads the tag that starts at the position", () => {
    expect(readMentionAt(text, 4)).toEqual(findMentions(text)[0]);
  });

  it("is null where no tag starts", () => {
    expect(readMentionAt(text, 0)).toBeNull();
    expect(readMentionAt(text, 5)).toBeNull();
    expect(readMentionAt("Mail me@[Sam](https://x.com)", 7)).toBeNull();
  });
});

describe("mentionsAccount", () => {
  it("is true only when the text tags the person", () => {
    const text = `Ask @[Sam Lee](${SAM}).`;

    expect(mentionsAccount(text, SAM)).toBe(true);
    expect(mentionsAccount(text, ALEX)).toBe(false);
  });
});
