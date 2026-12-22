import { afterEach, expect, it } from "vitest";
import {
  dayAtIndex,
  getGuardsByStructure,
  readExpeditionRules,
  setBlockTimestampSource,
} from "@bibliothecadao/eternum";
import { readSiteEffects, readSiteReward } from "@bibliothecadao/eternum/game-client";
import { boonDayFacts, type LabBoonDay } from "@/lab/game/boon-scenario";
import { readPlateReward } from "@/three/map-plates/plate-reward";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import { campBeside, SITE_TILE } from "./site-fixture";
import { readSiteCard } from "./site-card-plan";
import { readClearedSite } from "./site-receipt";

const ENTITY = (7n << 32n) + 710n;
const BOON_DAY = 3;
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

it.each([
  [{ bane: swarming }, 1265],
  [{ boon: "Warrior" }, 935],
  [{ boon: "Warrior", bane: swarming }, 1100],
] as readonly [LabBoonDay, number][])(
  "counts the guards of a day of %o alike on the map and the card",
  (today, count) => {
    const { store, site, structure } = effectSite(today);
    expect(getGuardsByStructure(structure, store)?.[0].troops.count).toBe(BigInt(count) * RESOURCE_PRECISION_BIGINT);
    expect(readSiteCard(store, site, structure, null).guard?.count).toBe(count);
    expect(store.require("Guard", { game_id: 1, structure_id: ENTITY, slot: 0 }).troops.count).toBe(1_100_000_000_000n);
  },
);

it("resolves effects through the actual realm ID inside a home namespace", () => {
  const { store, site, structure } = effectSite({ boon: "Hunter", bane: swarming });
  const home = store.require("Structure", { game_id: 1, entity_id: 7n });
  const homeKey = store.wireKeyOf("Structure", { game_id: 1, entity_id: 7n })!;
  const actualHome = (7n << 32n) + 1n;
  store.applyFacts([
    { model: "Structure", key: homeKey, value: null },
    { model: "HomeAspect", key: "0xa002", value: null },
    { model: "Structure", key: "0xb001", value: { ...home, entity_id: actualHome } },
    { model: "HomeAspect", key: "0xb002", value: { game_id: 1, home: actualHome, aspect: 1 } },
  ]);
  expect(readSiteEffects(store, site)).toEqual({ known: { foePercent: 115, payPercent: 125 } });
  expect(getGuardsByStructure(structure, store)?.[0].troops.count).toBe(1_265_000_000_000n);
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

it("leaves the Deep unchanged and refuses unknown effect facts", () => {
  const { store, site, structure } = effectSite({ boon: "Hunter", bane: swarming });
  const deep = { ...site, row: 32 };
  store.applyFacts([{ model: "ExpeditionSite", key: "0x72", value: deep }]);
  expect(getGuardsByStructure(structure, store)?.[0].troops.count).toBe(1_100_000_000_000n);
  expect(readSiteEffects(store, deep)).toEqual({ known: { foePercent: 100, payPercent: 100 } });
  expect(readSiteReward(store, deep).known).toBeUndefined();
  store.applyFacts([
    { model: "ExpeditionSite", key: "0x72", value: site },
    { model: "HomeAspect", key: "0xa002", value: null },
  ]);
  expect(readSiteReward(store, site).known).toBeUndefined();
  expect(getGuardsByStructure(structure, store)).toBeUndefined();
});
