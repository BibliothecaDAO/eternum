import { REALM_SKIN_FAMILIES, wornRealmSkinFamily } from "@bibliothecadao/eternum";
import { aspects, BuildingType, BUILDINGS_CENTER, StructureType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { REALM_RANKS, wornWardrobeFamily } from "../cosmetics/realm-skins";
import { resolveBuildingModelSelection } from "../scenes/hexception-building-model";
import { devconRealmKitPath } from "./devcon-realm-kit";
import { REALM_ASSETS, realmModelIndex } from "./realm-design";
import { SEASON_ONE_REALM_KIT_LEVELS, aspectWonderKitPath, seasonOneRealmKitPath } from "./realm-kit";

describe("Season 1 procedural Aspect Realm kit", () => {
  it("agrees across Cosmetics page, world map, and realm view for every held skin, Aspect, Wonder, equipped skin, and level", () => {
    expect(SEASON_ONE_REALM_KIT_LEVELS).toEqual(REALM_RANKS);
    const keepBuilding = {
      category: BuildingType.ResourceLabor,
      col: BUILDINGS_CENTER[0],
      row: BUILDINGS_CENTER[1],
      structureType: StructureType.Realm,
    };

    for (const skins of [[], [REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN]]) {
      for (const { id: aspect } of aspects) {
        for (const hasWonder of [false, true]) {
          for (const equipped of Object.values(REALM_SKIN_FAMILIES)) {
            for (const level of SEASON_ONE_REALM_KIT_LEVELS) {
              const wornFamily = wornRealmSkinFamily({ skins, aspect, hasWonder }, equipped);
              const cosmeticsSkin = wornWardrobeFamily({ skins, aspect, hasWonder, equipped });
              const showsWonder = wornFamily === REALM_SKIN_FAMILIES.WONDER_REALM_SKIN;
              const mapIndex = realmModelIndex(level, showsWonder, aspect, wornFamily);
              const mapAsset = REALM_ASSETS[mapIndex];
              const hexSelection = resolveBuildingModelSelection(keepBuilding, {
                stage: level,
                mainStructureType: StructureType.Realm,
                wonder: showsWonder,
                aspect,
                frontier: true,
                realmSkin: wornFamily,
              });

              const expectSeasonOne = wornFamily === REALM_SKIN_FAMILIES.SEASON_ONE_REALM_SKIN;
              expect(cosmeticsSkin.id === "season-1").toBe(expectSeasonOne);
              expect(mapAsset.skin === "season-1").toBe(expectSeasonOne);
              if (expectSeasonOne) {
                expect(mapAsset.aspect).toBe(aspect);
                expect(mapAsset.level).toBe(level);
                expect(hexSelection.tierPath).toBe(seasonOneRealmKitPath(aspect, level));
              } else if (showsWonder) {
                expect(mapAsset.wonder).toBe(true);
                expect(hexSelection.tierPath).toBe(mapAsset.path);
                expect(mapAsset.path).toBe(aspectWonderKitPath(aspect, level));
              } else {
                expect(mapIndex).toBe(level);
                expect(hexSelection.tierPath).toBeUndefined();
              }
            }
          }
        }
      }
    }

    for (const [family, variant] of [
      [REALM_SKIN_FAMILIES.DEVCON_REALM_SKIN, "devcon"],
      [REALM_SKIN_FAMILIES.GOLDEN_DEVCON_REALM_SKIN, "golden"],
    ] as const) {
      for (const level of SEASON_ONE_REALM_KIT_LEVELS) {
        const wornFamily = wornRealmSkinFamily({ skins: [family], aspect: 1, hasWonder: false }, family);
        expect(wornFamily).toBe(family);
        expect(REALM_ASSETS[realmModelIndex(level, false, 1, wornFamily)]!.path).toBe(
          devconRealmKitPath(variant, level),
        );
        const hexSelection = resolveBuildingModelSelection(keepBuilding, {
          stage: level,
          mainStructureType: StructureType.Realm,
          wonder: false,
          aspect: 1,
          frontier: true,
          realmSkin: wornFamily,
        });
        expect(hexSelection.tierPath).toBe(devconRealmKitPath(variant, level));
      }
    }
  });
});
