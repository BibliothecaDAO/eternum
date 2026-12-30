import type { HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { type AspectId, RealmLevels, StructureType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { ownLookOf } from "./use-skins-view";

const coloursOf = (told: Pick<HeraldPlayerStructure, "order" | "aspect"> | null) =>
  ownLookOf({
    facts: {
      skins: [],
      aspect: told?.aspect ?? null,
      hasWonder: false,
      equipped: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN,
    },
    rank: told && RealmLevels.City,
    game: null,
    realm: told && { ...REALM, ...told },
  }).colours;

const REALM = {
  entity_id: 7,
  name: null,
  category: StructureType.Realm,
  level: RealmLevels.City,
  realm_id: 1,
  coord_x: null,
  coord_y: null,
  resources_packed: "0",
  has_wonder: false,
  realm_skin: REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN,
};

const HAVOC: AspectId = 3;

it("dresses a player's home in their Realm's Order and Faction", () => {
  expect(coloursOf({ order: 6, aspect: HAVOC })).toEqual({ order: 6, aspect: HAVOC });
});

it.each([0, undefined])("dresses it in the Faction alone when the Order reads %s", (order) => {
  expect(coloursOf({ order, aspect: HAVOC })).toEqual({ order: undefined, aspect: HAVOC });
});

it("gives no colours to a visitor with no Realm", () => {
  expect(coloursOf(null)).toBeNull();
});
