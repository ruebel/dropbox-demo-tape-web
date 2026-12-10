import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { users } from "dropbox";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getUsers } from "@/services/user";
import { PlaylistDetails } from "@/components/PlaylistDetails/PlaylistDetails";
import {
  audioPostionAtom,
  audioStateAtom,
  playingPlaylistIdAtom,
  playingTrackIdAtom,
} from "@/state/audio";
import { notesSettingsAtom } from "@/state/notes";
import { playlistsAtom } from "@/state/playlists";
import { selectedTrackAtom } from "@/state/selection";
import { currentUserAtom } from "@/state/users";
import { AudioState, Playlist, PlaylistTrack } from "@/utils/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
// The panel has its own tests
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/services/user", () => ({ getUsers: vi.fn() }));

type Store = ReturnType<typeof createStore>;

function makeTrack(id: string, name: string) {
  return {
    ".tag": "file",
    id,
    name,
    path: `/band/${name}`,
    path_lower: `/band/${name.toLowerCase()}`,
    server_modified: "2026-10-01T12:00:00Z",
  } as PlaylistTrack;
}

const intro = makeTrack("id:intro", "Intro.mp3");
const bridge = makeTrack("id:bridge", "Bridge.mp3");
const DEMOS = {
  data: { artist: "Band", title: "Demos", tracks: [intro, bridge] },
  meta: { id: "id:demos", path_lower: "/band/demos.mix" },
} as unknown as Playlist;

function makeStore(playing?: { state: AudioState; track: PlaylistTrack }) {
  const store = createStore();
  store.set(playlistsAtom, [DEMOS]);
  store.set(notesSettingsAtom, { isPanelOpen: false });
  if (playing) {
    store.set(playingPlaylistIdAtom, DEMOS.meta.id);
    store.set(playingTrackIdAtom, playing.track.id);
    store.set(audioStateAtom, playing.state);
    store.set(audioPostionAtom, 30_000);
  }
  return store;
}

function renderPage(store: Store) {
  render(
    <Provider store={store}>
      <PlaylistDetails id={DEMOS.meta.id} />
    </Provider>
  );
}

// The row of a track, named by its number or icon, its name, and its dates
const row = (name: string) => screen.getByRole("button", { name: new RegExp(name) });

// A mouse click has a click count. Enter or Space on a button has none.
const click = (name: string, detail: number) => fireEvent.click(row(name), { detail });

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

describe("PlaylistDetails", () => {
  describe("on a desktop", () => {
    it("selects a track and opens the notes panel on one click, without playing", () => {
      const store = makeStore({ state: "playing", track: intro });
      renderPage(store);

      click("Bridge", 1);

      expect(store.get(selectedTrackAtom)).toEqual({
        playlistId: DEMOS.meta.id,
        trackId: bridge.id,
      });
      expect(store.get(notesSettingsAtom).isPanelOpen).toBe(true);
      expect(store.get(playingTrackIdAtom)).toBe(intro.id);
    });

    it("plays a track on a double click, and the panel follows playback", () => {
      const store = makeStore({ state: "playing", track: intro });
      renderPage(store);

      click("Bridge", 1);
      click("Bridge", 2);

      expect(store.get(playingTrackIdAtom)).toBe(bridge.id);
      expect(store.get(audioStateAtom)).toBe("loading");
      expect(store.get(selectedTrackAtom)).toBeNull();
    });

    it("keeps the playing track playing on a double click", () => {
      const store = makeStore({ state: "playing", track: intro });
      renderPage(store);

      click("Intro", 2);

      expect(store.get(audioStateAtom)).toBe("playing");
      expect(store.get(audioPostionAtom)).toBe(30_000);
    });

    it("resumes the paused track on a double click", () => {
      const store = makeStore({ state: "paused", track: intro });
      renderPage(store);

      click("Intro", 2);

      expect(store.get(audioStateAtom)).toBe("playing");
      expect(store.get(audioPostionAtom)).toBe(30_000);
    });
  });

  describe("Enter or Space on a track", () => {
    it("pauses the playing track", () => {
      const store = makeStore({ state: "playing", track: intro });
      renderPage(store);

      click("Intro", 0);

      expect(store.get(audioStateAtom)).toBe("paused");
    });

    it("resumes the paused track where it stopped", () => {
      const store = makeStore({ state: "paused", track: intro });
      renderPage(store);

      click("Intro", 0);

      expect(store.get(audioStateAtom)).toBe("playing");
      expect(store.get(audioPostionAtom)).toBe(30_000);
    });

    it("plays another track from the start", () => {
      const store = makeStore({ state: "paused", track: intro });
      renderPage(store);

      click("Bridge", 0);

      expect(store.get(playingTrackIdAtom)).toBe(bridge.id);
      expect(store.get(audioPostionAtom)).toBe(0);
    });
  });

  describe("on a phone", () => {
    beforeEach(() => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        addEventListener: () => {},
        matches: query === "(max-width: 768px)",
        removeEventListener: () => {},
      }));
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("plays a track on one tap", () => {
      const store = makeStore();
      renderPage(store);

      click("Bridge", 1);

      expect(store.get(playingTrackIdAtom)).toBe(bridge.id);
      expect(store.get(selectedTrackAtom)).toBeNull();
    });
  });

  it("marks the tracks someone else added or updated since the user played them", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    vi.mocked(getUsers).mockResolvedValue([
      { account_id: "dbid:band", name: { display_name: "Sam Lee" } } as users.BasicAccount,
    ]);
    const band = {
      modifiedBy: "dbid:band",
      rev: "2",
      sharing_info: { modified_by: "dbid:band", parent_shared_folder_id: "1", read_only: false },
    };
    const store = makeStore();
    store.set(playlistsAtom, [
      {
        ...DEMOS,
        data: {
          ...DEMOS.data,
          heardBy: { "dbid:me": { [intro.id]: "2", [bridge.id]: "1" } },
          tracks: [
            { ...intro, ...band },
            { ...bridge, ...band },
          ],
        },
      },
    ]);
    store.set(currentUserAtom, { account_id: "dbid:me" } as users.FullAccount);
    renderPage(store);

    // The uploader's name comes from a request for it
    await vi.waitFor(() =>
      expect(row("Bridge").textContent).toContain(
        "Bridge, new version updated by Sam Lee on Oct 1"
      )
    );
    expect(getUsers).toHaveBeenCalledWith(expect.anything(), ["dbid:band"]);
    expect(row("Intro").textContent).not.toContain("new");
    vi.useRealTimers();
  });

  it("does not show a track as playing when it plays from another playlist", () => {
    const store = makeStore({ state: "playing", track: intro });
    store.set(playingPlaylistIdAtom, "id:other");
    renderPage(store);

    expect(row("Intro").className).not.toContain("trackPlaying");
  });

  it("shows the playing track as playing", () => {
    renderPage(makeStore({ state: "playing", track: intro }));

    expect(row("Intro").className).toContain("trackPlaying");
  });
});
