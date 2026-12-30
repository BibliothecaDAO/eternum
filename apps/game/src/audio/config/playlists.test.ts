import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { AudioCategory } from "../types";
import { FRONTIER_POOLS, PLAYLISTS } from "./playlists";
import { getAllAssets } from "./registry";

const musicAssets = getAllAssets().filter((asset) => asset.category === AudioCategory.MUSIC);
const listedTracks = new Set<string>(
  [...Object.values(PLAYLISTS), ...Object.values(FRONTIER_POOLS)].flatMap((list) => list.tracks),
);

describe("music playlists", () => {
  it("list only registered music tracks", () => {
    const musicIds = new Set(musicAssets.map((asset) => asset.id));
    expect(nonEmpty(listedTracks).filter((id) => !musicIds.has(id))).toEqual([]);
  });

  it("give every registered music track a home", () => {
    expect(nonEmpty(musicAssets.map((asset) => asset.id)).filter((id) => !listedTracks.has(id))).toEqual([]);
  });

  it("register every track in the one music format", () => {
    expect(nonEmpty(musicAssets.map((asset) => asset.url)).filter((url) => !url.endsWith(".mp3"))).toEqual([]);
  });
});
