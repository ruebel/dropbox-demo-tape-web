import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Track } from "@/components/Track/Track";
import {
  audioStateAtom,
  playingPlaylistIdAtom,
  playingTrackIdAtom,
  sessionTrackErrorsAtom,
} from "@/state/audio";
import { usersAtom } from "@/state/users";
import { AudioState, PlaylistTrack, UserMap } from "@/utils/types";

const PLAYLIST = "id:demos";

function makeTrack(error?: string) {
  return {
    ".tag": "file",
    error,
    id: "track-1",
    name: "Song.mp3",
    path_lower: "/demos/song.mp3",
    server_modified: "2026-10-01T12:00:00Z",
  } as PlaylistTrack;
}

// The Tooltip on the error icon, or null. Each row also has Tooltips for its
// date and avatar.
function getErrorTooltip() {
  return document.querySelector("[class*=errorIcon] [role=tooltip]");
}

function renderTrack(track: PlaylistTrack, showErrorTooltip?: boolean) {
  render(
    <Provider store={createStore()}>
      <Track
        playlistId={PLAYLIST}
        index={1}
        onClick={() => {}}
        showErrorTooltip={showErrorTooltip}
        track={track}
      />
    </Provider>
  );
}

describe("Track", () => {
  afterEach(cleanup);

  it("describes a failed track with its error message", () => {
    renderTrack(makeTrack("This file was moved or deleted in Dropbox"));

    expect(getErrorTooltip()?.textContent).toBe(
      "This file was moved or deleted in Dropbox"
    );
    const button = screen.getByRole("button");
    const tooltipId = button.getAttribute("aria-describedby");
    expect(tooltipId).toBeTruthy();
    expect(document.getElementById(tooltipId as string)?.textContent).toBe(
      "This file was moved or deleted in Dropbox"
    );
  });

  it("has no error tooltip when the track has no error", () => {
    renderTrack(makeTrack());

    expect(getErrorTooltip()).toBeNull();
    expect(screen.getByRole("button").getAttribute("aria-describedby")).toBeNull();
  });

  it("leaves out the error tooltip when the message is shown elsewhere", () => {
    renderTrack(makeTrack("This file was moved or deleted in Dropbox"), false);

    expect(getErrorTooltip()).toBeNull();
    expect(screen.getByRole("button").getAttribute("aria-describedby")).toBeNull();
  });

  it("shows an error from this session that is not saved on the track", () => {
    const store = createStore();
    store.set(sessionTrackErrorsAtom, {
      "track-1": "Couldn't reach Dropbox. Check your connection.",
    });
    render(
      <Provider store={store}>
        <Track playlistId={PLAYLIST} index={1} onClick={() => {}} track={makeTrack()} />
      </Provider>
    );

    expect(getErrorTooltip()?.textContent).toBe(
      "Couldn't reach Dropbox. Check your connection."
    );
  });

  it("shows the folder under the title", () => {
    render(
      <Provider store={createStore()}>
        <Track
          playlistId={PLAYLIST}
          folder="/Demos/Disc 1"
          index={1}
          onClick={() => {}}
          track={makeTrack()}
        />
      </Provider>
    );

    expect(document.querySelector("[class*=folder]")?.textContent).toBe(
      "/Demos/Disc 1"
    );
  });

  describe("number column", () => {
    // The first path of each icon's SVG, to tell the icons apart
    const PLAY = "M8 5v14l11-7z";
    const PAUSE = "M6 19h4V5H6zm8-14v14h4V5z";
    const HEADSET = "M12 1c";

    // `playingFrom` is the playlist the track plays from
    function renderNumber(audioState?: AudioState, error?: string, playingFrom = PLAYLIST) {
      const store = createStore();
      if (audioState) {
        store.set(playingPlaylistIdAtom, playingFrom);
        store.set(playingTrackIdAtom, "track-1");
        store.set(audioStateAtom, audioState);
      }
      render(
        <Provider store={store}>
          <Track playlistId={PLAYLIST} index={7} onClick={() => {}} track={makeTrack(error)} />
        </Provider>
      );
    }

    // What the cell shows at rest, and on hover or focus
    function cell(part: "numberResting" | "numberHover") {
      const element = document.querySelector(`[class*=${part}]`);
      const path = element?.querySelector("path")?.getAttribute("d");
      return path ?? element?.textContent;
    }

    it("shows the number, and play on hover", () => {
      renderNumber();

      expect(cell("numberResting")).toBe("7");
      expect(cell("numberHover")).toBe(PLAY);
    });

    it("shows a headset for the playing track, and pause on hover", () => {
      renderNumber("playing");

      expect(cell("numberResting")).toMatch(HEADSET);
      expect(cell("numberHover")).toBe(PAUSE);
    });

    it("shows the number when the same file plays from another playlist", () => {
      renderNumber("playing", undefined, "id:other");

      expect(cell("numberResting")).toBe("7");
      expect(cell("numberHover")).toBe(PLAY);
      expect(screen.getByRole("button").className).not.toContain("trackPlaying");
    });

    it("shows a headset while the track loads, and play on hover", () => {
      renderNumber("loading");

      expect(cell("numberResting")).toMatch(HEADSET);
      expect(cell("numberHover")).toBe(PLAY);
    });

    it("shows the number for the paused track, and play on hover", () => {
      renderNumber("paused");

      expect(cell("numberResting")).toBe("7");
      expect(cell("numberHover")).toBe(PLAY);
    });

    it("shows only the error icon for a failed track", () => {
      renderNumber(undefined, "This file was moved or deleted in Dropbox");

      expect(document.querySelector("[class*=numberResting]")).toBeNull();
      expect(document.querySelector("[class*=numberHover]")).toBeNull();
      expect(document.querySelector("[class*=errorIcon] svg")).toBeTruthy();
    });
  });

  it("shows no folder when it has none", () => {
    renderTrack(makeTrack());

    expect(screen.getByRole("button").textContent).not.toContain("Demos");
    expect(document.querySelector("[class*=folder]")).toBeNull();
  });

  it.each([
    { hasChords: false, hasLyrics: false, hasNote: true, kind: "notes" },
    { hasChords: false, hasLyrics: true, hasNote: false, kind: "lyrics" },
    { hasChords: true, hasLyrics: false, hasNote: false, kind: "chords" },
    { hasChords: false, hasLyrics: true, hasNote: true, kind: "notes and lyrics" },
    { hasChords: true, hasLyrics: true, hasNote: false, kind: "lyrics and chords" },
    { hasChords: true, hasLyrics: true, hasNote: true, kind: "notes, lyrics, and chords" },
  ])("marks a track that has $kind", ({ hasChords, hasLyrics, hasNote, kind }) => {
    render(
      <Provider store={createStore()}>
        <Track
          playlistId={PLAYLIST}
          hasChords={hasChords}
          hasLyrics={hasLyrics}
          hasNote={hasNote}
          index={1}
          onClick={() => {}}
          track={makeTrack()}
        />
      </Provider>
    );

    const icon = screen.getByRole("button").querySelector("[class*=notesIcon]");
    // Shown on hover
    expect(icon?.querySelector("[role=tooltip]")?.textContent).toBe(`Track has ${kind}`);
    // Read by screen readers, after the track name
    expect(icon?.querySelector("[class*=visuallyHidden]")?.textContent).toBe(`, has ${kind}`);
    // The icon and the hover text are not read twice
    expect(icon?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.querySelector("[role=tooltip]")?.parentElement?.getAttribute("aria-hidden")).toBe(
      "true"
    );
  });

  it("colors the notes icon and lists the unread changes, one per line", () => {
    const changes = [
      "Chords updated by Alex Kim on Dec 9",
      "Notes updated by Sam Lee on Dec 7",
    ];
    render(
      <Provider store={createStore()}>
        <Track
          playlistId={PLAYLIST}
          hasNote={true}
          index={1}
          onClick={() => {}}
          track={makeTrack()}
          unreadChanges={changes}
        />
      </Provider>
    );

    const icon = screen.getByRole("button").querySelector("[class*=notesIcon]");
    expect(icon?.className).toContain("notesIconUnread");
    const lines = icon?.querySelectorAll("[role=tooltip] [class*=tooltipLine]") ?? [];
    expect([...lines].map((line) => line.textContent)).toEqual(changes);
    expect(icon?.querySelector("[class*=visuallyHidden]")?.textContent).toBe(
      ", Chords updated by Alex Kim on Dec 9; Notes updated by Sam Lee on Dec 7"
    );
  });

  it.each([
    { label: "New track uploaded by Sam Lee on Oct 1", unheard: "new" as const },
    { label: "New version updated by Sam Lee on Oct 1", unheard: "updated" as const },
  ])("shows a dot for a $unheard track: $label", ({ label, unheard }) => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    const store = createStore();
    store.set(usersAtom, {
      "dbid:band": { account_id: "dbid:band", name: { display_name: "Sam Lee" } },
    } as unknown as UserMap);
    const track = {
      ...makeTrack(),
      sharing_info: { modified_by: "dbid:band", parent_shared_folder_id: "1", read_only: false },
    };
    render(
      <Provider store={store}>
        <Track playlistId={PLAYLIST} index={1} onClick={() => {}} track={track} unheard={unheard} />
      </Provider>
    );
    vi.useRealTimers();

    const dot = screen.getByRole("button").querySelector("[class*=unheardDot]");
    // Shown on hover, and hidden from screen readers
    expect(dot?.querySelector("[role=tooltip]")?.textContent).toBe(label);
    expect(dot?.getAttribute("aria-hidden")).toBe("true");
    // Read by screen readers after the track name
    expect(screen.getByRole("button").textContent).toContain(
      `Song, ${label[0].toLowerCase()}${label.slice(1)}`
    );
  });

  it("shows the day of the last change and the avatar of who made it", () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    const store = createStore();
    store.set(usersAtom, {
      "dbid:band": {
        account_id: "dbid:band",
        name: { abbreviated_name: "SL", display_name: "Sam Lee" },
      },
    } as unknown as UserMap);
    const track = {
      ...makeTrack(),
      sharing_info: { modified_by: "dbid:band", parent_shared_folder_id: "1", read_only: false },
    };
    render(
      <Provider store={store}>
        <Track playlistId={PLAYLIST} index={1} onClick={() => {}} track={track} />
      </Provider>
    );
    vi.useRealTimers();

    const updated = document.querySelector("[class*=updated]");
    expect(screen.getByText("Oct 1")).toBeTruthy();
    expect(updated?.textContent).toContain("SL");
    expect(updated?.textContent).toContain("Updated by Sam Lee");
    // Read by screen readers as part of the row
    expect(screen.getByRole("button").textContent).toContain("Updated by Sam Lee on Oct 1");
  });

  it("shows only the day of the last change when who made it is not known", () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    renderTrack(makeTrack());
    vi.useRealTimers();

    const updated = document.querySelector("[class*=updated]");
    expect(updated?.querySelector("[class*=avatar]")).toBeNull();
    expect(screen.getByRole("button").textContent).toContain("Updated on Oct 1");
  });

  it("shows no dot for a track the user heard", () => {
    renderTrack(makeTrack());

    expect(document.querySelector("[class*=unheardDot]")).toBeNull();
  });

  it("does not color the notes icon without unread changes", () => {
    render(
      <Provider store={createStore()}>
        <Track
          hasNote={true}
          index={1}
          onClick={() => {}}
          playlistId={PLAYLIST}
          track={makeTrack()}
        />
      </Provider>
    );

    const icon = screen.getByRole("button").querySelector("[class*=notesIcon]");
    expect(icon?.className).not.toContain("notesIconUnread");
  });

  it("calls onNotesClick, not onClick, for a click on the notes icon", () => {
    const onClick = vi.fn();
    const onNotesClick = vi.fn();
    render(
      <Provider store={createStore()}>
        <Track
          playlistId={PLAYLIST}
          hasNote={true}
          index={1}
          onClick={onClick}
          onNotesClick={onNotesClick}
          track={makeTrack()}
        />
      </Provider>
    );
    const button = screen.getByRole("button");

    fireEvent.click(button.querySelector("[class*=notesIcon]") as HTMLElement);

    expect(onNotesClick).toHaveBeenCalledWith("track-1");
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledWith("track-1");
    expect(onNotesClick).toHaveBeenCalledTimes(1);
  });

  it("calls onClick for a click on the notes icon without onNotesClick", () => {
    const onClick = vi.fn();
    render(
      <Provider store={createStore()}>
        <Track
          hasNote={true}
          index={1}
          onClick={onClick}
          playlistId={PLAYLIST}
          track={makeTrack()}
        />
      </Provider>
    );

    fireEvent.click(
      screen.getByRole("button").querySelector("[class*=notesIcon]") as HTMLElement
    );

    expect(onClick).toHaveBeenCalledWith("track-1");
  });

  it("does not mark a track without notes", () => {
    renderTrack(makeTrack());

    expect(screen.getByRole("button").textContent).not.toContain("has notes");
  });

  describe("with onSelect, as on a desktop", () => {
    function renderSelectable(isSelected = false) {
      const handlers = { onClick: vi.fn(), onDoubleClick: vi.fn(), onSelect: vi.fn() };
      render(
        <Provider store={createStore()}>
          <Track
            index={1}
            isSelected={isSelected}
            playlistId={PLAYLIST}
            track={makeTrack()}
            {...handlers}
          />
        </Provider>
      );
      return handlers;
    }

    it("selects the track on one click", () => {
      const { onClick, onDoubleClick, onSelect } = renderSelectable();

      fireEvent.click(screen.getByRole("button"), { detail: 1 });

      expect(onSelect).toHaveBeenCalledWith("track-1");
      expect(onClick).not.toHaveBeenCalled();
      expect(onDoubleClick).not.toHaveBeenCalled();
    });

    it("calls onDoubleClick on the second click of a double click", () => {
      const { onClick, onDoubleClick, onSelect } = renderSelectable();
      const button = screen.getByRole("button");

      fireEvent.click(button, { detail: 1 });
      fireEvent.click(button, { detail: 2 });

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onDoubleClick).toHaveBeenCalledWith("track-1");
      expect(onClick).not.toHaveBeenCalled();
    });

    it("plays or pauses for Enter or Space, which have no click count", () => {
      const { onClick, onSelect } = renderSelectable();

      fireEvent.click(screen.getByRole("button"), { detail: 0 });

      expect(onClick).toHaveBeenCalledWith("track-1");
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("plays or pauses in one click on the play icon, without selecting", () => {
      const { onClick, onSelect } = renderSelectable();
      const playIcon = document.querySelector("[class*=numberHover]") as HTMLElement;

      fireEvent.click(playIcon, { detail: 1 });
      fireEvent.click(playIcon, { detail: 2 });

      expect(onClick).toHaveBeenCalledTimes(1);
      expect(onSelect).not.toHaveBeenCalled();
    });

    it("shows the selected track", () => {
      renderSelectable(true);

      expect(screen.getByRole("button").className).toMatch("trackSelected");
    });
  });
});
