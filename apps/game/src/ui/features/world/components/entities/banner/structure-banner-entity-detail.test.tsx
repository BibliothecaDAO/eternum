import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { getStructureName } from "@bibliothecadao/eternum";
import { nativeBlitzMapConstants } from "../../../../../../../../../contracts/l3/world-native/schema/balance.gen";
import {
  RESOURCE_PRECISION,
  RESOURCE_PRECISION_BIGINT,
  RIFT_MINE_KIND,
  ResourcesIds,
  StructureType,
  formatCharge,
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

const openFind = (category: StructureType, mine_kind: number, held = false, realms = 1) => {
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
        owner: held ? home.owner : "0x0",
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
    ...Array.from({ length: realms - 1 }, (_, index) => ({
      model: "Structure",
      key: `0xe${index}`,
      value: { ...home, entity_id: FIND + 1 + index },
    })),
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
])("a Blitz find of kind %s says what it is beside its name", (category, mineKind, word, icon) => {
  const { host, name } = openFind(category, mineKind);
  expect(host.textContent).toContain(words.siteTitle(name, word, undefined));
  expect(host.querySelector(`[data-icon="${icon}"]`)).not.toBeNull();
});

const gives = (host: HTMLElement) =>
  [...host.querySelectorAll("[data-find-gains] [role=img]")].map((gain) => gain.getAttribute("aria-label"));
const everyMinute = (amount: number, resource: ResourcesIds) =>
  `${formatRate(amount / 60)} ${resourceName(resource, false)}`;

it("a find's panel says what holding it gives by the minute", () => {
  expect(gives(openFind(StructureType.Mine, RIFT_MINE_KIND).host)).toEqual([everyMinute(600, ResourcesIds.Essence)]);
  unmount();
  expect(gives(openFind(StructureType.Camp, 0).host)).toEqual([everyMinute(60, ResourcesIds.Labor)]);
});

it("a camp nobody holds offers no settling", () => {
  expect(openFind(StructureType.Camp, 0).host.querySelector("[data-settle-camp]")).toBeNull();
});

it.each([1, 2])(
  "a held camp's panel settles it as a realm for labor for each of the %s realms its holder has",
  (realms) => {
    const settle = openFind(StructureType.Camp, 0, true, realms).host.querySelector("[data-settle-camp]")!;
    expect(settle.textContent).toContain(words.entityDetail.settleAsRealm);
    const oneRealm = Number(nativeBlitzMapConstants.SETTLE_LABOR) / RESOURCE_PRECISION;
    expect(settle.querySelector("button [role=img]")?.getAttribute("aria-label")).toMatch(
      new RegExp(`^${formatCharge(oneRealm * realms)} `),
    );
  },
);
