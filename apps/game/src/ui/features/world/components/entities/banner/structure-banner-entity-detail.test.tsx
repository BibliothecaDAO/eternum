import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { getStructureName } from "@bibliothecadao/eternum";
import {
  RESOURCE_PRECISION_BIGINT,
  RIFT_MINE_KIND,
  ResourcesIds,
  StructureType,
  formatAmount,
  formatRate,
  resourceName,
  sharedWords,
} from "@bibliothecadao/types";

import { InGame } from "@/testing/in-game";
import { BASE_REALM_ID, installBlitzBase } from "@/testing/frontier/blitz-base-fixture";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { words } from "@/ui/design-system/kit/words";
import { StructureBannerEntityDetail } from "./structure-banner-entity-detail";

const FIND = 41;

let unmount = () => {};
afterEach(() => unmount());

const openFind = (category: StructureType, mine_kind: number) => {
  const store = installLabGame("blitz", false);
  installBlitzBase(store, {});
  const home = store.require("Structure", { game_id: 1, entity_id: BASE_REALM_ID });
  store.applyFacts([
    {
      model: "Structure",
      key: "0xf1",
      value: {
        ...home,
        entity_id: FIND,
        owner: "0x0",
        base: { ...home.base, category, level: 0, troop_max_guard_count: 1 },
        metadata: { ...home.metadata, mine_kind },
      },
    },
    {
      model: "Guard",
      key: "0xf2",
      value: {
        game_id: 1,
        structure_id: FIND,
        slot: 0,
        troops: {
          category: "Knight",
          tier: "T1",
          count: String(1_000n * RESOURCE_PRECISION_BIGINT),
          stamina: { Inline: { amount: "0", settled_at: 0, remainder: 0 } },
          boosts: {
            incr_damage_dealt_percent_num: 0,
            incr_damage_dealt_end_at: 0,
            decr_damage_gotten_percent_num: 0,
            decr_damage_gotten_end_at: 0,
            incr_stamina_regen_percent_num: 0,
            incr_stamina_regen_seconds_left: 0,
            incr_explore_reward_percent_num: 0,
            incr_explore_reward_end_at: 0,
          },
          battle_cooldown_end: 0,
        },
        destroyed_tick: 0,
        oaths: 0,
        antidote: { rank: 0, expires_at: "0" },
      },
    },
  ] as never);
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <InGame store={store}>
        <StructureBannerEntityDetail structureEntityId={FIND} coordsLabel="Tile" />
      </InGame>,
    ),
  );
  unmount = () => act(() => root.unmount());
  return { host, name: getStructureName(store.require("Structure", { game_id: 1, entity_id: FIND }), store).name };
};

it.each([
  [StructureType.Mine, RIFT_MINE_KIND, sharedWords.mineNames[RIFT_MINE_KIND].one, "rift"],
  [StructureType.Camp, 0, sharedWords.structureNames[StructureType.Camp].one, "camp"],
  [StructureType.Beasts, 0, sharedWords.lair, "beasts"],
])("a Blitz find of kind %s says what it is beside its name", (category, mineKind, word, icon) => {
  const { host, name } = openFind(category, mineKind);
  expect(host.textContent).toContain(words.siteTitle(name, word, undefined));
  expect(host.querySelector(`[data-icon="${icon}"]`)).not.toBeNull();
});

const gives = (host: HTMLElement) =>
  [...host.querySelectorAll("[data-find-gains] [role=img]")].map((gain) => gain.getAttribute("aria-label"));
const once = (amount: number, resource: ResourcesIds) => `${formatAmount(amount)} ${resourceName(resource, false)}`;
const everyMinute = (amount: number, resource: ResourcesIds) =>
  `${formatRate(amount / 60)} ${resourceName(resource, false)}`;

it("a find's panel says what taking it gives: a pile once, a flow by the minute", () => {
  expect(gives(openFind(StructureType.Mine, RIFT_MINE_KIND).host)).toEqual([everyMinute(600, ResourcesIds.Essence)]);
  unmount();
  expect(gives(openFind(StructureType.Camp, 0).host)).toEqual([
    everyMinute(60, ResourcesIds.Labor),
    once(500, ResourcesIds.Wheat),
    once(5_000, ResourcesIds.Labor),
  ]);
  unmount();
  expect(gives(openFind(StructureType.Beasts, 0).host)).toEqual([
    once(80, ResourcesIds.Adamantine),
    once(80, ResourcesIds.Hartwood),
    once(80, ResourcesIds.Dragonhide),
  ]);
});

it("a camp's pile is given on its first capture only, and the panel says so", () => {
  const firstCapture = (host: HTMLElement) => host.querySelector("[data-first-capture]")?.textContent ?? null;
  expect(firstCapture(openFind(StructureType.Camp, 0).host)).toBe(words.entityDetail.onFirstCapture);
  unmount();
  expect(firstCapture(openFind(StructureType.Beasts, 0).host)).toBeNull();
  unmount();
  expect(firstCapture(openFind(StructureType.Mine, RIFT_MINE_KIND).host)).toBeNull();
});
