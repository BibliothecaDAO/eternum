import { afterEach, expect, it } from "vitest";
import {
  dayAtIndex,
  getGuardsByStructure,
  readExpeditionRules,
  setBlockTimestampSource,
} from "@bibliothecadao/eternum";
import { readSiteReward } from "@bibliothecadao/eternum/game-client";
import { boonDayFacts, type LabBoonDay } from "@/lab/game/boon-scenario";
import { readPlateReward } from "@/three/map-plates/plate-reward";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import { campBeside, SITE_TILE } from "./site-fixture";
import { readSiteCard } from "./site-card-plan";
import { readClearedSite } from "./site-receipt";

const ENTITY = (7n << 32n) + 710n;
const BOON_DAY = 0;
afterEach(() => setBlockTimestampSource(null));

function effectSite(today: LabBoonDay) {
  const fixture = campBeside("Camp", true, 100n, ENTITY);
  const { store } = fixture;
  store.applyFacts([
    { model: "GameRegistry", key: "0x3", value: gameRegistryRow({ end_at: "10000", scheduled_end_at: "10000" }) },
  ] as never);
  const at = dayAtIndex(readExpeditionRules(store, 1)!, BOON_DAY).start + 50;
  store.applyFacts([
    { model: "HomeAspect", key: "0xa002", value: { game_id: 1, home: 7n, aspect: 1 } },
    ...boonDayFacts(store, 1, BOON_DAY, today),
  ] as never);
  setBlockTimestampSource(() => at);
  return {
    ...fixture,
    at,
    site: store.require("ExpeditionSite", { game_id: 1, entity_id: ENTITY }),
    structure: store.require("Structure", { game_id: 1, entity_id: ENTITY }),
  };
}

const swarming = { kind: "Warrior", sender: 2 } as const;

it("shows the guards the contract stored, already moved by the Warrior, on the map and the card", () => {
  const { store, site, structure } = effectSite({ banes: [swarming] });
  const guard = store.require("Guard", { game_id: 1, structure_id: ENTITY, slot: 0 });
  const sent = 1_265n * RESOURCE_PRECISION_BIGINT;
  store.applyFacts([{ model: "Guard", key: "0x73", value: { ...guard, troops: { ...guard.troops, count: sent } } }]);
  expect(getGuardsByStructure(structure, store)?.[0].troops.count).toBe(sent);
  expect(readSiteCard(store, site, structure, null).guard?.count).toBe(1_265);
});

it("reads the Hunter through the actual realm ID inside a home namespace", () => {
  const { store, site } = effectSite({ boon: "Hunter" });
  const home = store.require("Structure", { game_id: 1, entity_id: 7n });
  const homeKey = store.wireKeyOf("Structure", { game_id: 1, entity_id: 7n })!;
  const actualHome = (7n << 32n) + 1n;
  store.applyFacts([
    { model: "Structure", key: homeKey, value: null },
    { model: "HomeAspect", key: "0xa002", value: null },
    { model: "Structure", key: "0xb001", value: { ...home, entity_id: actualHome } },
    { model: "HomeAspect", key: "0xb002", value: { game_id: 1, home: actualHome, aspect: 1 } },
  ]);
  expect(readSiteReward(store, site).known).toMatchObject({ reward: { amount: 1_031_250_000_000n } });
});

it("uses the Hunter's Boon for the preview while receipts retain the exact credited reward", () => {
  const { store, site, structure } = effectSite({ boon: "Hunter" });
  expect(readSiteCard(store, site, structure, null)).toMatchObject({
    payout: { resourceId: ResourcesIds.Labor, amount: 1031.25, fits: 1031.25 },
  });
  expect(readPlateReward(store, { entityId: Number(ENTITY) })).toEqual({ amount: 1031.25, unit: "Labor" });
  store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: {
        ...site,
        clear: {
          explorer_id: 201n,
          home_id: 7n,
          reward: { resource_type: ResourcesIds.Labor, amount: 1_980_000_000_000n },
        },
      },
    },
  ]);
  setBlockTimestampSource(() => 950);
  expect(readClearedSite(store, 1, SITE_TILE)?.site.clear?.reward).toEqual({
    resource_type: ResourcesIds.Labor,
    amount: 1_980_000_000_000n,
  });
});

it("says which fact is missing for a Deep row without ring rules and for a home without its Aspect", () => {
  const { store, site } = effectSite({ boon: "Hunter" });
  const deep = { ...site, row: 32 };
  store.applyFacts([{ model: "ExpeditionSite", key: "0x72", value: deep }]);
  expect(readSiteReward(store, deep)).toEqual({ unknown: "MISSING_SITE_GUARD_OR_RING_RULES" });
  store.applyFacts([
    { model: "ExpeditionSite", key: "0x72", value: site },
    { model: "HomeAspect", key: "0xa002", value: null },
  ]);
  expect(readSiteReward(store, site)).toEqual({ unknown: "MISSING_HOME_ASPECT" });
});
