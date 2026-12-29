import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { inLowFolder } from "@/three/utils/quality-model";

import { cloudPixels } from "./cloud-maker";
import { NOISE, packCloud, growthFile, landFile, packGrowth, packLand } from "./ground-file";
import { type GroundName, groundRequest, GROUNDS } from "./grounds";

const LOW_SUBDIVISIONS = 2;

const ALL_GROUNDS = Object.keys(GROUNDS) as GroundName[];

export async function makeGroundFiles(names = ALL_GROUNDS): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  files.set(NOISE.file, new Uint8Array(await packCloud(cloudPixels())));
  for (const name of names) {
    const request = groundRequest(name);
    const page = prepareTerrainPage(request);
    const land = landFile(GROUNDS[name].shape);
    if (!files.has(land)) {
      const lowPage = prepareTerrainPage({ ...request, subdivisions: LOW_SUBDIVISIONS });
      files.set(land, new Uint8Array(await packLand(page)));
      files.set(inLowFolder(land), new Uint8Array(await packLand(lowPage)));
    }
    files.set(growthFile(name), new Uint8Array(await packGrowth(page)));
  }
  return files;
}
