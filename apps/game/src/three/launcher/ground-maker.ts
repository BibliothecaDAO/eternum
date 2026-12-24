import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";

import { growthFile, landFile, packGrowth, packLand } from "./ground-file";
import { leanLand } from "./ground-lean";
import { type GroundName, groundRequest, GROUNDS } from "./grounds";

export async function makeGroundFiles(): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  for (const name of Object.keys(GROUNDS) as GroundName[]) {
    const page = prepareTerrainPage(groundRequest(name));
    const land = landFile(GROUNDS[name].shape);
    if (!files.has(land)) files.set(land, new Uint8Array(await packLand(leanLand(page))));
    files.set(growthFile(name), new Uint8Array(await packGrowth(page)));
  }
  return files;
}
