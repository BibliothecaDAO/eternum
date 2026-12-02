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

  it("keeps the track playing when the mood changes in the same place, and switches at its end", () => {
    const morning = startPlaylist("frontier.realm.morning");
    const waiting = wantPlaylist(morning, "frontier.realm.evening");
    expect(currentTrack(waiting)).toBe(currentTrack(morning));
    expect(currentTrack(nextTrack(waiting))).toBe(PLAYLISTS["frontier.realm.evening"].tracks[0]);
  });

  it("switches at once when the place changes", () => {
    const realm = startPlaylist("frontier.realm.day");
    expect(currentTrack(wantPlaylist(realm, "frontier.deep"))).toBe(PLAYLISTS["frontier.deep"].tracks[0]);
  });
});
