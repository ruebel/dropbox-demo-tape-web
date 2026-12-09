/*
 * A tag of a person in a note is a token with their name and their Dropbox
 * account id:
 *
 *   @[Sam Lee](dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc)
 *
 * The name is what the preview shows. The account id finds the person, so a
 * tag still works after they change their name. Tags send no notification.
 */

export type Mention = {
  accountId: string;
  // Where the token starts and ends in the text
  from: number;
  name: string;
  to: number;
};

// Matches "@[Sam Lee](dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc)": a name
// without brackets or line breaks, then a Dropbox account id
const MENTION_PATTERN = /@\[([^[\]\n]+)\]\((dbid:[\w-]+)\)/g;
// The same pattern, matched only where the search starts
const MENTION_AT_POS = new RegExp(MENTION_PATTERN.source, "y");

/**
 * The token that tags a person. Brackets in the name become parentheses,
 * so the token stays valid.
 */
export function formatMention(name: string, accountId: string) {
  const safeName = name.replaceAll("[", "(").replaceAll("]", ")").replaceAll("\n", " ").trim();
  return `@[${safeName}](${accountId})`;
}

/**
 * Every tag in the text, in order
 */
export function findMentions(text: string): Mention[] {
  return [...text.matchAll(MENTION_PATTERN)].map((match) => ({
    accountId: match[2],
    from: match.index,
    name: match[1],
    to: match.index + match[0].length,
  }));
}

/**
 * The tag that starts at `pos`, or null
 */
export function readMentionAt(text: string, pos: number): Mention | null {
  MENTION_AT_POS.lastIndex = pos;
  const match = MENTION_AT_POS.exec(text);
  if (!match) return null;
  return { accountId: match[2], from: pos, name: match[1], to: pos + match[0].length };
}

/**
 * Whether the text tags the person
 */
export function mentionsAccount(text: string, accountId: string) {
  return findMentions(text).some((mention) => mention.accountId === accountId);
}
