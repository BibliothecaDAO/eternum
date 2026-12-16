import { describe, expect, it } from "vitest";
import { PLAYLISTS } from "../config/playlists";
import { currentTrack, nextTrack, startPlaylist, wantPlaylist } from "./music-router-state";

describe("music router state", () => {
  it("plays the app's list in order, then starts it again", () => {
    const { tracks } = PLAYLISTS.app;
    let state = startPlaylist("app");
    const played = [currentTrack(state)];
    tracks.forEach(() => {
      state = nextTrack(state);
      played.push(currentTrack(state));
    });
    expect(played).toEqual([...tracks, tracks[0]]);
  });

  it("never plays a shuffled track twice in a row", () => {
    const first = startPlaylist("blitz", () => 0);
    const second = nextTrack(first, () => 0);
    expect(currentTrack(first)).toBe(PLAYLISTS.blitz.tracks[0]);
    expect(currentTrack(second)).toBe(PLAYLISTS.blitz.tracks[1]);
  });

  it("switches at once to another playlist, from its start, as a new turn", () => {
    const app = nextTrack(startPlaylist("app"));
    const blitz = wantPlaylist(app, "blitz", () => 2);
    expect([currentTrack(blitz), blitz.turn > app.turn]).toEqual([PLAYLISTS.blitz.tracks[2], true]);
    expect(wantPlaylist(blitz, "blitz")).toBe(blitz);
  });
});
