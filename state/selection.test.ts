import { createStore } from "jotai";
import { beforeEach, describe, expect, it } from "vitest";

import { playingPlaylistIdAtom, playingTrackIdAtom } from "@/state/audio";
import { playlistsAtom } from "@/state/playlists";
import { selectedTrackAtom, shownTrackAtom, trackStartsAtom } from "@/state/selection";
import { Playlist } from "@/utils/types";

const DEMOS = "id:demos";
const INTRO = { playlistId: DEMOS, trackId: "id:intro" };
const BRIDGE = { playlistId: DEMOS, trackId: "id:bridge" };
const OUTRO = { playlistId: DEMOS, trackId: "id:outro" };

function makeStore() {
  const store = createStore();
  const playlist = {
    data: {
      artist: "Band",
      title: "Demos",
      tracks: [{ id: "id:intro" }, { id: "id:bridge" }, { id: "id:outro" }],
    },
    meta: { id: DEMOS },
  } as unknown as Playlist;
  store.set(playlistsAtom, [playlist]);
  return store;
}

// What the audio hook does when a track starts
function play(store: ReturnType<typeof createStore>, track: typeof INTRO) {
  store.set(playingPlaylistIdAtom, track.playlistId);
  store.set(playingTrackIdAtom, track.trackId);
  store.set(trackStartsAtom, track);
}

beforeEach(() => {
  localStorage.clear();
});

describe("shownTrackAtom", () => {
  it("is null while nothing plays and nothing is selected", () => {
    expect(makeStore().get(shownTrackAtom)).toBeNull();
  });

  it("follows the playing track without a selection", () => {
    const store = makeStore();

    play(store, INTRO);
    expect(store.get(shownTrackAtom)).toEqual(INTRO);

    play(store, BRIDGE);
    expect(store.get(shownTrackAtom)).toEqual(BRIDGE);
  });

  it("stays on the selected track while playback moves on", () => {
    const store = makeStore();
    play(store, INTRO);

    store.set(selectedTrackAtom, OUTRO);
    play(store, BRIDGE);

    expect(store.get(shownTrackAtom)).toEqual(OUTRO);
  });

  it("follows playback again once playback reaches the selected track", () => {
    const store = makeStore();
    play(store, INTRO);
    store.set(selectedTrackAtom, BRIDGE);

    play(store, BRIDGE);
    play(store, OUTRO);

    expect(store.get(selectedTrackAtom)).toBeNull();
    expect(store.get(shownTrackAtom)).toEqual(OUTRO);
  });

  it("shows the playing track when the selected track left its playlist", () => {
    const store = makeStore();
    play(store, INTRO);

    store.set(selectedTrackAtom, { playlistId: DEMOS, trackId: "id:gone" });

    expect(store.get(shownTrackAtom)).toEqual(INTRO);
  });
});

describe("selectedTrackAtom", () => {
  it("clears the selection when the user selects the playing track", () => {
    const store = makeStore();
    play(store, INTRO);
    store.set(selectedTrackAtom, BRIDGE);

    store.set(selectedTrackAtom, INTRO);
    play(store, BRIDGE);

    expect(store.get(selectedTrackAtom)).toBeNull();
    expect(store.get(shownTrackAtom)).toEqual(BRIDGE);
  });
});
