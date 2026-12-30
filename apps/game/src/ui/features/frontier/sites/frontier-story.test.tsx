import { afterEach, expect, it, vi } from "vitest";
import { buildStoryEventPresentation, configManager, type SiteKind } from "@bibliothecadao/eternum";
import { BEASTS, guardedSiteKind, StructureType } from "@bibliothecadao/types";
import { campBeside, SITE, SITE_TILE } from "./site-fixture";

vi.stubGlobal("localStorage", { getItem: () => null });
afterEach(() => vi.restoreAllMocks());
const KINDS = ["Camp", "Rift", "Ruin", "Beasts"] as const;
const SPECIES = { Camp: BEASTS.golem.name, Rift: BEASTS.fairy.name, Ruin: "Wyvern", Beasts: BEASTS.cyclops.name };

const titleOf = (kind: (typeof KINDS)[number]) => guardedSiteKind(StructureType[kind], { name: SPECIES[kind] });

function encounter(kind: SiteKind) {
  const { store } = campBeside(kind);
  store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: {
        ...store.require("ExpeditionSite", { game_id: 1, entity_id: SITE }),
        row: 2,
        initial_guard_count: "1000000000000",
      },
    },
  ] as never);
  return store;
}

function battle(army: number, guard: number, defenderId = SITE, defenderPlayer = "0x0") {
  const side = (player: string, after: number) => ({
    player,
    category: "Knight",
    tier: "T1",
    before: "1000000000000",
    after: String(after * 1e9),
    roll: 0,
  });
  return {
    storyType: "BattleEvent",
    storyPayload: {
      attacker_id: 201,
      defender_id: defenderId,
      attacker: side("0x111", army),
      defender: side(defenderPlayer, guard),
    },
    ownerAddress: "0x111",
    viewerAddress: "0x111",
  } as never;
}
const names = (address: string | bigint) => (BigInt(address) === 0x111n ? "clientlane" : "rival");

it.each(KINDS)(
  "tells every verdict for %s in its story and names the site by its one name, even after clearing",
  (site) => {
    const store = encounter(site);
    for (const [army, guard, verdict] of [
      [694, 572, "Guard holds"],
      [694, 0, "Victory"],
      [0, 572, "Army lost"],
      [0, 0, "Army lost"],
    ] as const) {
      if (guard === 0)
        store.applyFacts([
          {
            model: "ExpeditionSite",
            key: "0x72",
            value: {
              ...store.require("ExpeditionSite", { game_id: 1, entity_id: SITE }),
              clear: { explorer_id: 201, home_id: 7, reward: null },
            },
          },
          { model: "Structure", key: "0x71", value: null },
        ] as never);
      const story = buildStoryEventPresentation(battle(army, guard), store, names);
      expect(story.title).toBe(`clientlane vs ${titleOf(site)} · ${verdict}`);
      expect(story.description).toContain(`Defender [${titleOf(site)}]: ${titleOf(site)}`);
      expect(story.description).toContain(`Defender forces: ${SPECIES[site]} [`);
      expect(story.description).toContain(`Outcome: ${verdict}`);
    }
  },
);

it("uses the same verdict vocabulary for Frontier army fights", () => {
  const store = encounter("Camp");
  expect(buildStoryEventPresentation(battle(694, 572, 301, "0x222"), store, names).title).toBe(
    "clientlane vs rival · Guard holds",
  );
});

it.each(KINDS)("names a %s discovery in Events by its site's name, and its kind beside it", (kind) => {
  const store = encounter(kind);
  store.applyFacts([{ model: "Structure", key: "0x71", value: null }]);
  const presentation = buildStoryEventPresentation(
    {
      storyType: "ExplorationReward",
      storyPayload: {
        explorer_id: 201,
        coord: { x: SITE_TILE.col, y: 2, alt: false },
        amount: "12500000000",
        resource_type: 38,
      },
    } as never,
    store,
  );
  expect(presentation.title).toBe(`${titleOf(kind)} found: +13 Essence`);
  expect(presentation.description).not.toContain(titleOf(kind));
});

it("does not print a Frontier realm's off-map founding coordinates", () => {
  const store = encounter("Camp");
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  const presentation = buildStoryEventPresentation(
    {
      storyType: "RealmCreatedStory",
      entityId: 7,
      ownerAddress: "0x111",
      storyPayload: { coord: { x: 2873492105, y: 2873498369 } },
    } as never,
    store,
    names,
  );
  expect(presentation.description).toBe("Created by clientlane");
});

it("names an encounter outside the synced scope by its site's name, never a Vanguard or a beast guard", () => {
  const store = encounter("Camp");
  expect(buildStoryEventPresentation(battle(694, 572, 999), store, names).title).toBe(
    `clientlane vs ${guardedSiteKind(StructureType.Beasts)} · Guard holds`,
  );
});
