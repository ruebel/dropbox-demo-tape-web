// A change to a run of lines: the lines from `start` up to `end` in the old
// text become `lines`. An insertion has `start` equal to `end`.
type Hunk = { end: number; lines: string[]; start: number };

// Above this many cells, the diff stops looking for lines the two texts
// share and replaces the whole changed part, to bound the work
const MAX_DIFF_CELLS = 4_000_000;

/**
 * Lists the changes that turn the lines `a` into the lines `b`, in order.
 * Lines both texts share at the start and the end are skipped first, so a
 * small edit to a long text stays cheap.
 */
function diffLines(a: string[], b: string[]): Hunk[] {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);
  if (midA.length === 0 && midB.length === 0) return [];
  if ((midA.length + 1) * (midB.length + 1) > MAX_DIFF_CELLS) {
    return [{ end: prefix + midA.length, lines: midB, start: prefix }];
  }

  // lcs[i][j] is the length of the longest run of shared lines, in order,
  // in midA from i and midB from j
  const lcs = Array.from({ length: midA.length + 1 }, () =>
    new Array<number>(midB.length + 1).fill(0)
  );
  for (let i = midA.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      lcs[i][j] =
        midA[i] === midB[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const hunks: Hunk[] = [];
  let current: Hunk | null = null;
  let i = 0;
  let j = 0;
  while (i < midA.length || j < midB.length) {
    if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
      current = null;
      i++;
      j++;
      continue;
    }
    if (!current) {
      current = { end: prefix + i, lines: [], start: prefix + i };
      hunks.push(current);
    }
    if (j < midB.length && (i === midA.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
      current.lines.push(midB[j]);
      j++;
    } else {
      i++;
      current.end = prefix + i;
    }
  }
  return hunks;
}

function overlaps(a: Hunk, b: Hunk) {
  const isSameInsert = a.start === a.end && b.start === b.end && a.start === b.start;
  return isSameInsert || (a.start < b.end && b.start < a.end);
}

/**
 * The lines `start` to `end` of `base`, with the hunks in that range applied
 */
function applyHunks(base: string[], start: number, end: number, hunks: Hunk[]) {
  const lines: string[] = [];
  let pos = start;
  for (const hunk of hunks) {
    lines.push(...base.slice(pos, hunk.start), ...hunk.lines);
    pos = hunk.end;
  }
  lines.push(...base.slice(pos, end));
  return lines;
}

/**
 * Merges two edited versions of a text, line by line. `base` is the text both
 * started from. Changes to different lines are both kept. Where both changed
 * the same lines in different ways, `mine` is kept.
 */
export function mergeLines(base: string, mine: string, theirs: string) {
  if (mine === base || mine === theirs) return theirs;
  if (theirs === base) return mine;

  const baseLines = base.split("\n");
  const hunks = [
    ...diffLines(baseLines, mine.split("\n")).map((hunk) => ({ hunk, isMine: true })),
    ...diffLines(baseLines, theirs.split("\n")).map((hunk) => ({ hunk, isMine: false })),
  ].sort((a, b) => a.hunk.start - b.hunk.start || a.hunk.end - b.hunk.end);

  const lines: string[] = [];
  let pos = 0;
  let index = 0;
  while (index < hunks.length) {
    // The hunks that overlap each other, from either side
    const group = [hunks[index]];
    let start = hunks[index].hunk.start;
    let end = hunks[index].hunk.end;
    index++;
    while (index < hunks.length && group.some((g) => overlaps(g.hunk, hunks[index].hunk))) {
      start = Math.min(start, hunks[index].hunk.start);
      end = Math.max(end, hunks[index].hunk.end);
      group.push(hunks[index]);
      index++;
    }

    const mineVersion = applyHunks(
      baseLines,
      start,
      end,
      group.filter((g) => g.isMine).map((g) => g.hunk)
    );
    const theirVersion = applyHunks(
      baseLines,
      start,
      end,
      group.filter((g) => !g.isMine).map((g) => g.hunk)
    );
    const onlyTheirs = group.every((g) => !g.isMine);

    lines.push(...baseLines.slice(pos, start), ...(onlyTheirs ? theirVersion : mineVersion));
    pos = end;
  }
  lines.push(...baseLines.slice(pos));
  return lines.join("\n");
}

/**
 * The edits that turn `from` into `to`, one per run of changed lines, as
 * character positions in `from`. Small edits let an editor keep the cursor
 * in place.
 */
export function getLineChanges(from: string, to: string) {
  const fromLines = from.split("\n");
  const toLines = to.split("\n");
  // Where each line of `from` starts, and one more for an insertion after
  // the last line
  const offsets: number[] = [];
  let offset = 0;
  for (const line of fromLines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  offsets.push(offset);

  return diffLines(fromLines, toLines).map(({ end, lines, start }) => {
    if (end < fromLines.length) {
      // Replaces whole lines, with their line endings
      return {
        from: offsets[start],
        insert: lines.map((line) => line + "\n").join(""),
        to: offsets[end],
      };
    }
    if (start > 0) {
      // Runs to the end of the text, which has no line ending after it, so
      // the change starts at the line ending before its first line
      return {
        from: offsets[start] - 1,
        insert: lines.map((line) => "\n" + line).join(""),
        to: from.length,
      };
    }
    return { from: 0, insert: lines.join("\n"), to: from.length };
  });
}
