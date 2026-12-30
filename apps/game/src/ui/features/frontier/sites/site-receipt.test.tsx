import { describe, expect, it } from "vitest";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";
import { beastOf, TileOccupier, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { guardSiteWith } from "@/testing/frontier/site-guards";
import { campBeside, reloadSiteFacts, SITE, SITE_TILE } from "./site-fixture";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { drawPart } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { readClearedSite, receiptOf } from "./site-receipt";
import { receiptLines, receiptSheet } from "./site-receipt-screen";
import { attackTargetName } from "./site-marks";
import { words } from "@/ui/design-system/kit/words";

const LOOK = hudLook("frontier", true);

const receiptText = (selected: Parameters<typeof receiptOf>[0]): string => {
  const { surface, clear: put } = drawPart(LOOK, receiptLines(receiptOf(selected), LOOK));
  const text = surface.textContent!;
  put();
  return text;
};

const clear = (store: NativeFactStore, amount: bigint | null, resourceType = 23) => {
  const site = store.require("ExpeditionSite", { game_id: 1, entity_id: SITE });
  store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: {
        ...site,
        clear: {
          explorer_id: 201n,
          home_id: 7n,
          reward: amount === null ? null : { resource_type: resourceType, amount },
        },
      },
    },
    { model: "TileOccupancy", key: "0x90", value: null },
    { model: "Structure", key: "0x71", value: null },
  ]);
  guardSiteWith(store, { count: 0n });
};

it.each([0n, 1n, 10_000_000_000n, 550_000_000_000n])(
  "shows the credited %s, rounded as every reward reads, including capped and empty credits",
  (amount) => {
    const { store } = campBeside();
    clear(store, amount);
    const receipt = readClearedSite(store, 1, SITE_TILE)!;
    const markup = receiptText(receipt);
    expect(markup).toContain(`${amount === 1n ? "<1" : amount / RESOURCE_PRECISION_BIGINT}Labor`);
    expect(receipt.site.clear?.reward?.amount).toBe(amount);
  },
);

it("shows a cleared receipt when a beast has no credited resource, and no receipt for a standing site", () => {
  const { store } = campBeside("Beasts");
  expect(readClearedSite(store, 1, SITE_TILE)).toBeNull();
  clear(store, null);
  const markup = receiptText(readClearedSite(store, 1, SITE_TILE)!);
  expect(markup).toContain("Cleared");
  expect(markup).not.toContain("Labor");
});

it.each([
  ["Rift", 38, "Essence"],
  ["Ruin", 37, "LORDS"],
] as const)("reads the %s credit from the receipt", (kind, resourceType, name) => {
  const { store } = campBeside(kind);
  clear(store, 750_000_000n, resourceType);
  const selected = readClearedSite(store, 1, SITE_TILE)!;
  expect(selected.site.clear).toEqual({
    explorer_id: 201n,
    home_id: 7n,
    reward: { resource_type: resourceType, amount: 750_000_000n },
  });
  const markup = receiptText(selected);
  expect(markup).toContain(`<1${name}`);
});

it("names a cleared herd and band by their beaten guard, and by the kind of site alone without its row", () => {
  const said = (store: NativeFactStore) => receiptText(readClearedSite(store, 1, SITE_TILE)!);
  const { store } = campBeside("Beasts");
  clear(store, null);
  expect(said(store)).toContain(words.siteCleared.cleared(beastOf("herd", 0).name));
  guardSiteWith(store, { category: "Archer" });
  expect(said(store)).toContain(words.siteCleared.cleared(beastOf("band", 0).name));
  store.applyFacts([{ model: "Guard", key: "0x73", value: null }]);
  expect(said(store)).toContain(words.siteCleared.cleared(attackTargetName("Beasts")));
});

it("offers the selected army its move onto a beaten site, with its price, on a phone as on a computer", () => {
  const { store } = campBeside();
  clear(store, null);
  const receipt = receiptOf(readClearedSite(store, 1, SITE_TILE)!);
  const moves: string[] = [];
  const move = { prices: [{ of: "stamina" as const, amount: 20 }], onMove: () => moves.push("sent") };
  const verbOn = (phone: boolean, given: typeof move | null) => {
    const look = hudLook("frontier", phone);
    const { surface, clear: put } = drawPart(
      look,
      receiptSheet(receipt, given, () => {}, { look, width: 320, height: 600 } as FrameSpace),
    );
    const verb = [...surface.querySelectorAll("button")].find((button) => button.textContent?.includes(words.move));
    verb?.click();
    const said = verb?.textContent;
    put();
    return said;
  };
  expect(verbOn(false, move)).toContain("20");
  expect(verbOn(true, move)).toContain("20");
  expect(moves).toEqual(["sent", "sent"]);
  expect([verbOn(true, null), verbOn(false, null)]).toEqual([undefined, undefined]);
});

describe("the marker and receipt survive occupancy and snapshots", () => {
  it("replaces the camp atomically, stays beside an army, and rebuilds from facts alone", () => {
    const { store } = campBeside();
    store.applyFacts([
      {
        model: "TileOccupancy",
        key: "0x90",
        value: { game_id: 1, ...SITE_TILE, entity_id: SITE, category: TileOccupier.Camp, is_structure: true },
      },
    ]);
    const projection = new WorldSpatialProjection({ store });
    projection.start();
    expect(projection.getStructure(SITE)?.clearedSite).toBeUndefined();
    clear(store, 10_000_000_000n);
    expect(projection.getStructure(SITE)?.clearedSite).toBe(true);
    expect(store.entityOccupancy(1, SITE)).toBeUndefined();
    expect(store.get("Structure", { game_id: 1, entity_id: SITE })).toBeUndefined();
    expect(store.get("Guard", { game_id: 1, structure_id: SITE, slot: 0 })?.troops.count).toBe(0n);
    store.applyFacts([
      { model: "TileOccupancy", key: "0x75", value: null },
      {
        model: "TileOccupancy",
        key: "0x91",
        value: {
          game_id: 1,
          ...SITE_TILE,
          entity_id: 201,
          category: TileOccupier.ExplorerKnightT1,
          is_structure: false,
        },
      },
    ]);
    expect(projection.getArmiesAtHex(SITE_TILE).map((army) => army.entityId)).toEqual([201]);
    expect(projection.getStructuresAtHex(SITE_TILE).map((site) => site.entityId)).toEqual([SITE]);
    const receipt = readClearedSite(store, 1, SITE_TILE)!;
    expect(receipt.site.clear?.reward?.amount).toBe(10_000_000_000n);
    const restored = reloadSiteFacts(store);
    const reloaded = new WorldSpatialProjection({ store: restored });
    reloaded.start();
    expect(reloaded.getStructure(SITE)?.clearedSite).toBe(true);
    expect(reloaded.getArmiesAtHex(SITE_TILE).map((army) => army.entityId)).toEqual([201]);
    expect(readClearedSite(restored, 1, SITE_TILE)).toEqual(receipt);
    reloaded.dispose();
    store.applyFacts([
      { model: "TileOccupancy", key: "0x91", value: null },
      {
        model: "TileOccupancy",
        key: "0x75",
        value: {
          game_id: 1,
          alt: false,
          col: 41,
          row: 2,
          entity_id: 201,
          category: TileOccupier.ExplorerKnightT1,
          is_structure: false,
        },
      },
    ]);
    expect(projection.getArmiesAtHex(SITE_TILE)).toEqual([]);
    expect(projection.getStructure(SITE)?.clearedSite).toBe(true);
    store.applyFacts([{ model: "ExpeditionSite", key: "0x72", value: null }]);
    expect(projection.getStructure(SITE)).toBeUndefined();
    expect(readClearedSite(store, 1, SITE_TILE)).toBeNull();
    projection.dispose();
  });
});
