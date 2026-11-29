import { describe, expect, it } from "vitest";
import { PLAYLISTS } from "../config/playlists";
import { currentTrack, nextTrack, startPlaylist } from "./music-router-state";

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
    const first = startPlaylist("frontier", () => 0);
    const second = nextTrack(first, () => 0);
    expect(currentTrack(first)).toBe(PLAYLISTS.frontier.tracks[0]);
    expect(currentTrack(second)).toBe(PLAYLISTS.frontier.tracks[1]);
  });
});
