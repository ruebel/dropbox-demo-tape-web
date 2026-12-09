import { removeExtension } from "@/utils/file";
import { PlaylistTrack } from "@/utils/types";

/*
 * Reads the old markdown notes files, to move their notes into the playlist
 * (see utils/legacyNotes.ts). The app no longer writes them. A notes file is
 * markdown with one "## " section per track:
 *
 *   # Basement Demos
 *
 *   Text above the first section, which is not moved.
 *
 *   ## Intro
 *   <!-- track: id:a4ayc_80_OEAAAAAAAAAXw -->
 *
 *   Needs more bass.
 *
 *   ### Lyrics
 *
 *   [Verse 1]
 *   ...
 *
 * The comment holds the track's Dropbox file id. The text before "### Lyrics"
 * is the track's note, and the text after it is the track's lyrics.
 */

// Only the id and name are needed, so tests and callers can pass less
export type TrackRef = Pick<PlaylistTrack, "id" | "name">;

export type NotesSection = {
  // The heading text, without the "#" marks
  heading: string;
  // 1 for a "# " heading and 2 for a "## " heading. Only level 2 sections
  // belong to tracks.
  level: 1 | 2;
  lyrics: string;
  note: string;
  // The section's text as it is in the file, from its heading line up to the
  // next section, with "\n" line endings
  raw: string;
  // The id in the section's track comment, or null without one
  trackId: string | null;
};

export type NotesDocument = {
  // The text before the first section, with "\n" line endings
  preamble: string;
  sections: NotesSection[];
};

const TRACK_COMMENT_START = "<!-- track:";
const TRACK_COMMENT_END = "-->";
const LYRICS_HEADING = "### Lyrics";

/**
 * The heading of a track's section: the file name without its extension
 */
export function getTrackHeading(track: TrackRef) {
  return track.name.includes(".") ? removeExtension(track.name) : track.name;
}

function toLf(text: string) {
  return text.replaceAll("\r\n", "\n");
}

/**
 * The level of an ATX heading line ("## Intro" is 2), or 0 for any other line
 */
function getHeadingLevel(line: string) {
  let level = 0;
  while (line[level] === "#") level++;
  if (level === 0 || level > 6) return 0;
  // "#hashtag" is not a heading
  const next = line[level];
  return next === undefined || next === " " || next === "\t" ? level : 0;
}

/**
 * Whether a line opens or closes a fenced code block. A heading inside a code
 * block is not a heading.
 */
function isFence(line: string) {
  const text = line.trimStart();
  return text.startsWith("```") || text.startsWith("~~~");
}

/**
 * The text of a heading line: "## Intro ##" is "Intro"
 */
function getHeadingText(line: string) {
  const text = line.slice(getHeadingLevel(line)).trim();
  // Removes an optional closing sequence, such as the "##" in "Intro ##"
  const lastWord = text.slice(text.lastIndexOf(" ") + 1);
  const isClosing = lastWord !== "" && [...lastWord].every((c) => c === "#");
  return isClosing ? text.slice(0, text.length - lastWord.length).trim() : text;
}

/**
 * Gets "id:abc" from "<!-- track: id:abc -->", or null for any other line
 */
function getTrackIdFromLine(line: string) {
  const text = line.trim();
  if (!text.startsWith(TRACK_COMMENT_START) || !text.endsWith(TRACK_COMMENT_END)) {
    return null;
  }

  const id = text
    .slice(TRACK_COMMENT_START.length, -TRACK_COMMENT_END.length)
    .trim();
  return id || null;
}

const isBlank = (line: string) => line.trim() === "";

/**
 * Joins lines without the blank lines at the start and the end
 */
function joinWithoutOuterBlankLines(lines: string[]) {
  let start = 0;
  let end = lines.length;
  while (start < end && isBlank(lines[start])) start++;
  while (end > start && isBlank(lines[end - 1])) end--;
  return lines.slice(start, end).join("\n");
}

/**
 * Splits a section's lines (without the heading line) into its track id,
 * note, and lyrics
 */
function parseSectionBody(lines: string[]) {
  const first = lines.findIndex((line) => !isBlank(line));
  const trackId = first === -1 ? null : getTrackIdFromLine(lines[first]);
  const body = trackId ? lines.slice(first + 1) : lines;

  let inFence = false;
  const lyricsAt = body.findIndex((line) => {
    if (isFence(line)) inFence = !inFence;
    return !inFence && isLyricsHeading(line);
  });

  if (lyricsAt === -1) {
    return { lyrics: "", note: joinWithoutOuterBlankLines(body), trackId };
  }

  return {
    lyrics: joinWithoutOuterBlankLines(body.slice(lyricsAt + 1)),
    note: joinWithoutOuterBlankLines(body.slice(0, lyricsAt)),
    trackId,
  };
}

function isLyricsHeading(line: string) {
  return line.trim().toLowerCase() === LYRICS_HEADING.toLowerCase();
}

/**
 * Splits a notes file into the text before the first section and one section
 * per "# " or "## " heading. Headings inside fenced code blocks do not start
 * a section. Line endings become "\n". Joining the preamble and each
 * section's `raw` gives back the text.
 */
export function parseNotes(text: string): NotesDocument {
  const lines = toLf(text).split("\n");
  const preambleLines: string[] = [];
  const groups: { level: 1 | 2; lines: string[] }[] = [];
  let current = preambleLines;
  let inFence = false;

  for (const line of lines) {
    if (!inFence) {
      const level = getHeadingLevel(line);
      if (level === 1 || level === 2) {
        const group = { level: level as 1 | 2, lines: [] as string[] };
        groups.push(group);
        current = group.lines;
      }
    }
    if (isFence(line)) inFence = !inFence;
    current.push(line);
  }

  // Every line but the last ends with "\n", so each piece keeps its own
  // line endings and the pieces join back into the text
  const withEndings = (group: string[], isLast: boolean) =>
    group.join("\n") + (isLast || group.length === 0 ? "" : "\n");

  const sections = groups.map((group, index) => {
    const [headingLine, ...body] = group.lines;
    return {
      heading: getHeadingText(headingLine),
      level: group.level,
      raw: withEndings(group.lines, index === groups.length - 1),
      ...parseSectionBody(body),
    };
  });

  return {
    preamble: withEndings(preambleLines, groups.length === 0),
    sections,
  };
}

/**
 * Finds each track's section. A section with a track id belongs to that
 * track. A track without one gets the first section with its name (ignoring
 * case) and no track id, so a section added by hand in another editor
 * belongs to its track. Returns the section index by track id. A section can
 * belong to only one track.
 */
export function matchTrackSections(doc: NotesDocument, tracks: TrackRef[]) {
  const trackIds = new Set(tracks.map((track) => track.id));
  const matches = new Map<string, number>();
  const claimed = new Set<number>();

  doc.sections.forEach((section, index) => {
    const { level, trackId } = section;
    if (level === 2 && trackId && trackIds.has(trackId) && !matches.has(trackId)) {
      matches.set(trackId, index);
      claimed.add(index);
    }
  });

  for (const track of tracks) {
    if (matches.has(track.id)) continue;

    const heading = getTrackHeading(track).toLowerCase();
    const index = doc.sections.findIndex(
      (section, i) =>
        !claimed.has(i) &&
        section.level === 2 &&
        !section.trackId &&
        section.heading.toLowerCase() === heading
    );
    if (index > -1) {
      matches.set(track.id, index);
      claimed.add(index);
    }
  }

  return matches;
}

