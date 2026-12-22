import { readPlateReward } from "@/three/map-plates/plate-reward";
import { nonEmpty } from "@/testing/non-empty";
import { guardSiteWith } from "@/testing/frontier/site-guards";
import { configManager, VEIL_DEPTH, type SiteKind } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT, resourceName, ResourcesIds, TroopType } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { readSiteCard } from "./site-card-plan";
import { campBeside, SITE } from "./site-fixture";

const SPACING = 40;
const RING_WIDTH = release.definition.settlement.rings.width;
const PAID = {
  Beasts: ResourcesIds.Wheat,
  Camp: ResourcesIds.Labor,
  Rift: ResourcesIds.Essence,
} as const satisfies Partial<Record<SiteKind, ResourcesIds>>;

const RINGS = release.definition.settlement.rings.rules.flatMap((rings, layer) =>
  rings.map(({ troops, pay_percent }, index) => ({ layer, ring: index + 1, troops, share: pay_percent })),
);

const stepsFromCentre = (layer: number, ring: number, dark: number) => {
  if (ring === dark) return RING_WIDTH * (dark - 1) + 1;
  return RING_WIDTH * (layer === 0 ? ring : dark - ring);
};

const UNEVEN_DRAW = 55;
const guardFound = (troops: number) => troops - UNEVEN_DRAW;

const siteInRing = (kind: SiteKind, { layer, ring, troops }: (typeof RINGS)[number]) => {
  const { store, site, structure } = campBeside(kind);
  const dark = release.definition.settlement.rings.rules[layer]!.length;
  const placed = {
    ...site,
    col: SPACING / 2 + stepsFromCentre(layer, ring, dark),
    row: SPACING * layer + SPACING / 2,
    initial_guard_count: BigInt(guardFound(troops)) * RESOURCE_PRECISION_BIGINT,
  };
  const settlement = store.require("SettlementRules", { game_id: 1 });
  store.applyFacts([
    { model: "SettlementRules", key: "0x2", value: { ...settlement, spacing: SPACING } },
    { model: "ExpeditionSite", key: "0x72", value: placed },
  ]);
  return { store, site: placed, structure };
};

afterEach(() => vi.restoreAllMocks());

it.each(RINGS)("says on the card and the plate the $share% the contract pays in layer $layer, ring $ring", (place) => {
  vi.spyOn(configManager, "isFrontier").mockReturnValue(true);
  const amount = (guardFound(place.troops) * place.share) / 100;
  for (const [kind, resourceId] of nonEmpty(Object.entries(PAID) as [keyof typeof PAID, ResourcesIds][])) {
    const { store, site, structure } = siteInRing(kind, place);
    const card = readSiteCard(store, site, structure, null).payout;
    const plate = readPlateReward(store, { entityId: SITE });
    if (amount === 0) {
      expect(card).toBeNull();
      expect(plate).toBeUndefined();
      continue;
    }
    expect(card).toMatchObject({ resourceId, amount });
    expect(plate).toEqual({ amount, unit: resourceName(resourceId, true) });
  }
  const { store, site, structure } = siteInRing("Beasts", place);
  guardSiteWith(store, { category: TroopType.Archer });
  expect(readSiteCard(store, site, structure, null)).toMatchObject({
    payout: null,
    holdsOath: place.layer !== VEIL_DEPTH,
  });
});

it("pays half, three quarters, all and a quarter more of the Surface's guards", () => {
  expect(RINGS.filter(({ layer }) => layer === 0).map(({ troops, share }) => (troops * share) / 100)).toEqual([
    500, 1_500, 4_000, 10_000,
  ]);
});
