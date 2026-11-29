import { describe, expect, it } from "vitest";
import { FRONTIER_BUILDING_TYPES, ResourcesIds } from "@bibliothecadao/types";
import { getAllAssets } from "@/audio/config/registry";
import { buildingSoundId, getResourceSoundId } from "./utils";

const registered = new Set(getAllAssets().map((asset) => asset.id));
const resources = Object.values(ResourcesIds).filter((value): value is ResourcesIds => typeof value === "number");

describe("game sound table", () => {
  it("gives every Frontier building its own registered sound, never the mine's fallback", () => {
    const sounds = FRONTIER_BUILDING_TYPES.map(buildingSoundId);
    expect(sounds.filter((id) => id === "building.construct.mine" || !registered.has(id))).toEqual([]);
  });

  it("plays only registered sounds for every resource", () => {
    expect(resources.map(getResourceSoundId).filter((id) => !registered.has(id))).toEqual([]);
  });
});
