import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BuildingType, ResourceMiningTypes, getBuildingFromResource } from "@bibliothecadao/types";
import { ResourceIdToMiningType } from "@bibliothecadao/eternum";
import { buildingModelPaths, BUILDINGS_GROUPS } from "@/three/constants/scene-constants";
import manifest from "../../../../../asset-sources/building-thumbnails.json";
import { buildingThumbnailModelSha256 } from "../../../../../scripts/building-thumbnail-hash.mjs";
import { assertIconFill } from "../../../../../../../scripts/icons/normalize.mjs";
import { nonEmpty } from "@/testing/non-empty";
import { BuildingThumbnail } from "./building-thumbnail";

function dom(element: React.ReactElement) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(element);
  return container;
}

const entries = manifest as Record<string, { model: string; modelSha256: string; imageSha256: string }>;
const sha256 = (path: string) =>
  createHash("sha256")
    .update(readFileSync(`public${path}`))
    .digest("hex");

describe("construction model thumbnails", () => {
  it("renders every building from its current in-game GLB", () => {
    const scene = buildingModelPaths();
    const models: Partial<Record<BuildingType | ResourceMiningTypes, string>> = {
      ...scene[BUILDINGS_GROUPS.BUILDINGS],
      ...scene[BUILDINGS_GROUPS.RESOURCES_MINING],
    };
    for (const [resource, kind] of Object.entries(ResourceIdToMiningType)) {
      models[getBuildingFromResource(Number(resource))] = scene[BUILDINGS_GROUPS.RESOURCES_MINING][kind];
    }
    const kinds = Object.values(BuildingType).filter((value): value is BuildingType => typeof value === "number");
    const rendered = new Set<string>();
    for (const building of nonEmpty(kinds)) {
      const src = dom(<BuildingThumbnail building={building} />)
        .querySelector("img")
        ?.getAttribute("src");
      expect(src, `building ${building}`).toMatch(/^\/images\/buildings\/construction\//);
      expect(entries[src!]?.model, `model for ${building}`).toBe(models[building]);
      expect(models[building]).toBeTruthy();
      rendered.add(src!);
    }
    expect([...rendered].sort()).toEqual(Object.keys(entries).sort());
  });

  it("fills its frame with every building", async () => {
    for (const image of nonEmpty(Object.keys(entries))) {
      expect((await assertIconFill(`public${image}`, image)).fill, image).toBeGreaterThanOrEqual(0.85);
    }
  });

  it("ships the recorded current model and rendered PNG bytes", () => {
    for (const [image, entry] of nonEmpty(Object.entries(entries))) {
      expect(
        buildingThumbnailModelSha256(entry.model, process.cwd()),
        `${entry.model}: regenerate construction thumbnails`,
      ).toBe(entry.modelSha256);
      expect(sha256(image), image).toBe(entry.imageSha256);
      const png = readFileSync(`public${image}`);
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([384, 384]);
    }
  });
});
