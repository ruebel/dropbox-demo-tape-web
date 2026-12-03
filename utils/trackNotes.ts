import { removeExtension } from "@/utils/file";
import { PlaylistTrack } from "@/utils/types";

/*
 * A playlist's notes file is markdown with one "## " section per track:
 *
 *   # Basement Demos
 *
 *   Text above the first section is kept as it is.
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

export type TrackText = {
  lyrics: string;
  note: string;
};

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
export const LYRICS_HEADING = "### Lyrics";
// What a "### Lyrics" line in a note becomes, so the note does not turn into
// lyrics
const RENAMED_LYRICS_HEADING = "### Lyrics (note)";

/**
 * The heading of a track's section: the file name without its extension
 */
export function getTrackHeading(track: TrackRef) {
  return track.name.includes(".") ? removeExtension(track.name) : track.name;
}

/**
 * Text for a new notes file, before any track has a section
 */
export function newNotesFile(playlistTitle: string) {
  return `# ${playlistTitle}\n`;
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
export function getTrackIdFromLine(line: string) {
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

/**
 * Gets the note and lyrics of each track that has a section, by track id
 */
export function readTrackNotes(text: string, tracks: TrackRef[]) {
  const doc = parseNotes(text);
  const notes = new Map<string, TrackText>();

  matchTrackSections(doc, tracks).forEach((index, trackId) => {
    const { lyrics, note } = doc.sections[index];
    notes.set(trackId, { lyrics, note });
  });

  return notes;
}

/**
 * Where each track's section is in the text, from the start of its heading
 * line to the start of the next section. The text must have "\n" line
 * endings, like the text in the editor.
 */
export function getTrackSections(text: string, tracks: TrackRef[]) {
  const doc = parseNotes(text);
  const trackIdByIndex = new Map<number, string>();
  matchTrackSections(doc, tracks).forEach((index, trackId) =>
    trackIdByIndex.set(index, trackId)
  );

  const sections: { from: number; to: number; trackId: string }[] = [];
  let from = doc.preamble.length;
  doc.sections.forEach((section, index) => {
    const to = from + section.raw.length;
    const trackId = trackIdByIndex.get(index);
    if (trackId) sections.push({ from, to, trackId });
    from = to;
  });

  return sections;
}

/**
 * Prepares text the user typed for a section. Removes blank lines at the
 * start and end. Changes "#" and "##" headings into "###", so the text
 * cannot start a new section. In a note, renames a "### Lyrics" line, so the
 * note does not turn into lyrics.
 */
export function cleanTrackText(value: string, field: keyof TrackText) {
  let inFence = false;
  const lines = toLf(value).split("\n").map((line) => {
    const isFenceLine = isFence(line);
    if (isFenceLine) inFence = !inFence;
    if (inFence || isFenceLine) return line;

    const level = getHeadingLevel(line);
    if (level === 1 || level === 2) {
      return `###${line.slice(level)}`;
    }
    if (field === "note" && isLyricsHeading(line)) {
      return RENAMED_LYRICS_HEADING;
    }
    return line;
  });

  return joinWithoutOuterBlankLines(lines);
}

function buildSection(
  headingLine: string,
  trackId: string,
  { lyrics, note }: TrackText,
  isLast: boolean
) {
  const lines = [headingLine, `${TRACK_COMMENT_START} ${trackId} ${TRACK_COMMENT_END}`];
  if (note) lines.push("", note);
  if (lyrics) lines.push("", LYRICS_HEADING, "", lyrics);

  // A blank line before the next section
  return lines.join("\n") + (isLast ? "\n" : "\n\n");
}

/**
 * Ends text with a blank line, so a section can follow it. Empty text stays
 * empty.
 */
function endWithBlankLine(text: string) {
  if (text === "" || text.endsWith("\n\n")) return text;
  return text.endsWith("\n") ? `${text}\n` : `${text}\n\n`;
}

/**
 * Ends text with one line ending, for the end of the file
 */
function endWithOneLineEnding(text: string) {
  let end = text.length;
  while (end > 0 && text[end - 1] === "\n") end--;
  return end === 0 ? "" : `${text.slice(0, end)}\n`;
}

/**
 * Sets a track's note, lyrics, or both, and returns the new file text. Only
 * the track's section changes, and the rest of the text stays as it is:
 *
 * - A track with a section gets its section rewritten, with its heading line
 *   kept and its track id added when it had none.
 * - A track without a section gets a new one, before the first section of a
 *   track that comes later in `tracks`, or at the end.
 * - A track whose note and lyrics are both empty loses its section.
 *
 * `tracks` is the playlist's tracks in order. A file with "\r\n" line
 * endings keeps them. Returns the same text when nothing changes, or when
 * the track is not in `tracks`.
 */
export function writeTrackNotes(
  text: string,
  tracks: TrackRef[],
  trackId: string,
  update: Partial<TrackText>
) {
  const track = tracks.find((t) => t.id === trackId);
  if (!track) return text;

  const doc = parseNotes(text);
  const matches = matchTrackSections(doc, tracks);
  const index = matches.get(trackId);
  const section = index === undefined ? undefined : doc.sections[index];
  const current = { lyrics: section?.lyrics ?? "", note: section?.note ?? "" };
  const next = {
    lyrics:
      update.lyrics === undefined
        ? current.lyrics
        : cleanTrackText(update.lyrics, "lyrics"),
    note:
      update.note === undefined ? current.note : cleanTrackText(update.note, "note"),
  };

  if (next.lyrics === current.lyrics && next.note === current.note) return text;

  // The preamble is chunk 0, so section i is chunk i + 1
  const chunks = [doc.preamble, ...doc.sections.map((s) => s.raw)];
  const isEmpty = !next.note && !next.lyrics;

  if (index !== undefined && section) {
    const isLast = index === doc.sections.length - 1;
    if (isEmpty) {
      chunks.splice(index + 1, 1);
      if (isLast) {
        chunks[chunks.length - 1] = endWithOneLineEnding(chunks[chunks.length - 1]);
      }
    } else {
      const headingLine = section.raw.split("\n")[0];
      chunks[index + 1] = buildSection(headingLine, trackId, next, isLast);
    }
  } else if (!isEmpty) {
    const position = new Map(tracks.map((t, i) => [t.id, i]));
    const trackPosition = position.get(trackId) as number;
    const sectionPosition = new Map<number, number>();
    matches.forEach((sectionIndex, id) => {
      sectionPosition.set(sectionIndex, position.get(id) as number);
    });

    const before = doc.sections.findIndex(
      (_, i) => (sectionPosition.get(i) ?? -1) > trackPosition
    );
    const isLast = before === -1;
    const at = isLast ? chunks.length : before + 1;
    chunks[at - 1] = endWithBlankLine(chunks[at - 1]);
    chunks.splice(
      at,
      0,
      buildSection(`## ${getTrackHeading(track)}`, trackId, next, isLast)
    );
  }

  const result = chunks.join("");
  return text.includes("\r\n") ? result.replaceAll("\n", "\r\n") : result;
}
