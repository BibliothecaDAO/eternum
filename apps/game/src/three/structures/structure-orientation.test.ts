import { StructureType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { resolveStructureRotationY } from "./structure-orientation";
import {
  FALLEN_REALM_RUIN_PATH,
  FRONTIER_BEASTS,
  FRONTIER_CAMP_MODEL_PATH,
  SUPPLY_POST_MODEL_PATH,
} from "./frontier-beast";
import {
  BUILDINGS_GROUPS,
  buildingModelPaths,
  CAMP_MODEL_PATH,
  getStructureModelPaths,
  REALM_MODEL_PATHS,
  RiftModelPath,
  VILLAGE_MODEL_PATH,
} from "../constants/scene-constants";

import { formatStructureCosmeticTarget, getCosmeticRegistry } from "../cosmetics/registry";

const catalog = getStructureModelPaths();
const realmTarget = formatStructureCosmeticTarget(StructureType.Realm);
const realmSkins = getCosmeticRegistry().filter(
  (entry) =>
    entry.category === "structure-skin" &&
    entry.appliesTo.some((target) => target === realmTarget || target.startsWith(`${realmTarget}:`)),
);

describe("orientation follows the models drawn", () => {
  it.each([
    ...Object.values(REALM_MODEL_PATHS),
    VILLAGE_MODEL_PATH,
    CAMP_MODEL_PATH,
    FRONTIER_CAMP_MODEL_PATH,
    SUPPLY_POST_MODEL_PATH,
  ])("faces settlement %s toward the camera for every tile rotation and local template offset", (path) => {
    for (let direction = 0; direction < 6; direction++) {
      for (const templateOffset of [0, Math.PI]) {
        expect(resolveStructureRotationY([path], (direction * Math.PI) / 3 + templateOffset)).toBe(0);
      }
    }
  });

  it("faces the freed camp supply post to the camera at every tile rotation", () => {
    const freedCamp = catalog[StructureType.Camp].at(-1)!;
    expect(freedCamp).toBe(SUPPLY_POST_MODEL_PATH);
    for (let direction = 0; direction < 6; direction++) {
      expect(resolveStructureRotationY([freedCamp], (direction * Math.PI) / 3)).toBe(0);
    }
  });

  it.each(Object.entries(FRONTIER_BEASTS))(
    "preserves %s tile heading alone or with a ruin, and keeps rift alignment when paired with a rift",
    (_, { path }) => {
      for (const paths of [[path], [FALLEN_REALM_RUIN_PATH, path]]) {
        for (let direction = 0; direction < 6; direction++) {
          const rotation = (direction * Math.PI) / 3;
          expect(resolveStructureRotationY(paths, rotation)).toBe(rotation);
        }
      }
      for (let direction = 0; direction < 6; direction++) {
        expect(resolveStructureRotationY([RiftModelPath, path], (direction * Math.PI) / 3)).toBe(0);
      }
    },
  );

  it.each([
    catalog[StructureType.Bank][0],
    catalog[StructureType.Hyperstructure][0],
    catalog[StructureType.Mine][1],
    FALLEN_REALM_RUIN_PATH,
  ])("preserves the existing rotation for %s without a facing model", (path) => {
    expect(resolveStructureRotationY([path], 1.25)).toBe(1.25);
  });

  it("keeps a rift standing alone unturned, so its sparks and rocks stay on the breach its tile carves", () => {
    for (let direction = 0; direction < 6; direction++) {
      expect(resolveStructureRotationY([RiftModelPath], (direction * Math.PI) / 3)).toBe(0);
    }
  });
});

describe("cosmetic skins inherit the facing of their model family", () => {
  it.each(realmSkins)("faces registered realm skin $id at every tile heading", (skin) => {
    for (let direction = 0; direction < 6; direction++) {
      expect(resolveStructureRotationY(skin.assetPaths, (direction * Math.PI) / 3)).toBe(0);
    }
  });

  it("faces every local settlement model", () => {
    const paths = buildingModelPaths();
    for (const group of [BUILDINGS_GROUPS.REALMS, BUILDINGS_GROUPS.VILLAGE]) {
      for (const path of Object.values(paths[group])) {
        expect(resolveStructureRotationY([path], 1.25)).toBe(0);
      }
    }
  });

  it("does not give standalone attachments the facing of the realm they attach to", () => {
    const attachments = getCosmeticRegistry().filter(
      (entry) => entry.category === "attachment" && entry.appliesTo.includes(realmTarget),
    );
    expect(attachments.length).toBeGreaterThan(0);
    for (const attachment of attachments) {
      expect(resolveStructureRotationY(attachment.assetPaths, 1.25)).toBe(1.25);
    }
  });
});
