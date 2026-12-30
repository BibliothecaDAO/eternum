import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  entityHomeNamespace,
  readExpeditionRules,
  mapDay,
  veilBossOfDay,
  VEIL_BOSS_KINDS,
} from "@bibliothecadao/eternum";
import { beastFamilyName, PET_KINDS, petHaunts, siteBeastOf, VEIL_BOSSES } from "@bibliothecadao/types";
import { nonEmpty } from "@/testing/non-empty";
import { spireScenario } from "@/lab/game/spire-scenario";
import { freedPets } from "@/lab/game/meadow-answers";
import { petPortrait } from "@/ui/design-system/domain-icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { ringRulesFacts } from "../sites/ring-rules-fixture";
import { realmBoard } from "../build/build-fixture";
import { readCollectionCount, collectionPets, petHint } from "./pet-collection";

it("shows every kind, counts a pair just once and uses the freed pet's looks and rule strength", () => {
  const { store, realm } = realmBoard();
  expect(nonEmpty(collectionPets(store, realm)).filter((p) => p.freed)).toEqual([]);
  store.applyFacts(freedPets(store, String(realm.entity_id), { col: 8, row: 10 }) as never);
  const rows = collectionPets(store, realm);
  expect(rows.map((p) => p.model)).toEqual(PET_KINDS.map((b) => b.model));
  expect(rows.map((p) => p.family)).toEqual(PET_KINDS.map((b) => ("family" in b ? beastFamilyName(b.family) : b.name)));
  expect(readCollectionCount(store, realm)).toBe(words.clearing.count(9, PET_KINDS.length));
  expect(rows.filter((p) => p.freed)).toHaveLength(9);
  for (const row of nonEmpty(rows)) {
    expect(row.strength).toBe(store.require("PetRules", { game_id: realm.game_id }).kind_strengths_bps[row.kind - 1]);
    expect(
      readFileSync(new URL("../../../../../public" + petPortrait(row.model), import.meta.url)).toString("ascii", 8, 12),
    ).toBe("WEBP");
    if (row.freed) {
      expect(store.require("Pet", { game_id: realm.game_id, pet_id: row.id })).toMatchObject({
        kind: row.kind,
        looks: row.looks,
      });
      expect(petHint(store, realm, row, 0)).toBe(words.clearing.freed);
    }
  }
});

it("points every silhouette to a haunt and matches Hollow and Veil encounters", () => {
  const contract = readFileSync(resolve("../../contracts/l3/world-native/src/pets.cairo"), "utf8");
  const stragglers = contract.split("pub fn straggler_pet")[1]!.split("}")[0]!;
  const hollow = Array.from(stragglers.matchAll(/=> ([A-Z]+),/g), (m) => m[1]).sort();
  const surface = ringRulesFacts().filter((f) => f.value.layer === 0);
  const haunts = PET_KINDS.map(({ model }, i) => ({
    model,
    at: petHaunts(i + 1, (ring) => surface[ring - 1]!.value.discovery),
  }));
  for (const { model, at } of nonEmpty(haunts)) {
    const rings = at.find((h) => h.layer === 0)?.rings ?? [];
    const found = surface.filter(({ value: { ring, discovery } }) =>
      PET_KINDS.some(
        (beast) =>
          "family" in beast &&
          discovery[`${beast.family}_bps`] > 0 &&
          siteBeastOf(beast.family, 0, { gameHasDeep: true, ring }).model === model,
      ),
    );
    expect(rings).toEqual(found.map((f) => f.value.ring));
  }
  for (const { at } of nonEmpty(haunts)) expect(at.length).toBeGreaterThan(0);
  const on = (layer: number) =>
    haunts
      .filter((h) => h.at.some((a) => a.layer === layer))
      .map((h) => h.model.toUpperCase())
      .sort();
  expect(on(2)).toEqual(hollow);
  const firstRing = Number(/HOLLOW_PET_RING: u8 = (\d+);/.exec(contract)![1]);
  for (const { at } of nonEmpty(haunts)) {
    const hollow = at.find((h) => h.layer === 2);
    if (hollow) expect(hollow.rings).toEqual(Array.from({ length: 5 - firstRing }, (_, i) => firstRing + i));
  }
  expect(on(1)).toEqual(
    Object.values(VEIL_BOSSES)
      .map((b) => b.model.toUpperCase())
      .sort(),
  );
});

it("uses the region's current day, wraps to the next rotation and stops at season end", () => {
  const { store } = spireScenario();
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const rules = readExpeditionRules(store, realm.game_id)!;
  const today = mapDay(rules, rules.startMainAt)!;
  const region = entityHomeNamespace(realm.entity_id);
  const first = VEIL_BOSSES[veilBossOfDay(rules.seed, region, 0)].model;
  const pet = collectionPets(store, realm).find((p) => p.model === first)!;
  expect(petHint(store, realm, pet, today.end - 1)).toContain(words.clearing.next(pet.name, 1));
  expect(petHint(store, realm, pet, today.end)).toContain(words.clearing.next(pet.name, 1 + VEIL_BOSS_KINDS.length));
  expect(petHint(store, realm, pet, rules.endAt)).toContain(words.clearing.ended);
});
