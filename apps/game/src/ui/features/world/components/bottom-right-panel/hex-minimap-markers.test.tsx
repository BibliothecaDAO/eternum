const gameMode = vi.hoisted(() => ({ id: "blitz" }));
vi.mock("@/config/game-modes/use-game-mode-config", () => ({ useGameModeConfig: () => gameMode }));
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TileOccupier } from "@bibliothecadao/types";

import { HexMinimap } from "./hex-minimap";

// One known entity, a player's realm with id 42; the game's synchronized configuration is not this test's business.
vi.mock("@/hooks/use-fact-view", () => ({
  useFactView: () =>
    new Map([
      ["42", { name: "map-realm", owner: "own" }],
      ["43", { name: "flame", owner: "enemy", undefended: true }],
      ["44", { name: "hyperstructure", owner: "nobody" }],
      ["45", { name: "map-army", owner: "ally", value: "••" }],
    ]),
}));
vi.mock("@/ui/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ui/config")>()),
  FELT_CENTER: () => 0,
}));

/** The minimap drawn with one tile, occupied as the world says, carrying this entity id. */
const draw = (occupierType: number, occupierId = "0", look?: "classic" | "badges") =>
  renderToStaticMarkup(
    <HexMinimap
      tiles={[{ col: 0, row: 0, biome: 11, occupier_type: occupierType, occupier_id: occupierId }]}
      selectedHex={null}
      cameraTargetHex={null}
      look={look}
    />,
  );

describe("a site the world places with no entity of its own", () => {
  it.each([
    [TileOccupier.Spire, "spire"],
    [TileOccupier.DormantSpire, "spire"],
    [TileOccupier.ReservedHyperstructure, "hyperstructure"],
    [TileOccupier.Chest, "chest"],
    [TileOccupier.SupplyPost, "camp"],
    [TileOccupier.EmptyRealm, "realm"],
  ])("draws occupier %s as its %s", (type, meaning) => {
    expect(draw(Number(type))).toContain(`data-marker="${meaning}"`);
  });
});

describe("an entity on the tile", () => {
  it("draws a live entity's own marker, and nothing on an empty tile that still carries a stale entity id", () => {
    expect(draw(TileOccupier.RealmRegularLevel1, "42")).toContain('data-marker="map-realm" data-owner="own"');
    expect(draw(TileOccupier.None, "42")).not.toContain("data-marker=");
  });
});

it("uses the game's category meaning before an encounter's entity facts arrive", () => {
  try {
    gameMode.id = "frontier";
    expect(draw(TileOccupier.Camp)).toContain('data-marker="beast-troll"');
    expect(draw(TileOccupier.Beasts)).toContain('data-marker="beast-cyclops"');
    gameMode.id = "blitz";
    expect(draw(TileOccupier.Camp)).toContain('data-marker="camp"');
  } finally {
    gameMode.id = "blitz";
  }
});

describe("a Deep site marker", () => {
  const drawn = (markup: string) => {
    const host = document.createElement("div");
    host.innerHTML = markup;
    const marker = host.querySelector("[data-marker]")!;
    const outline = marker.querySelector("polygon")!;
    const emblem = marker.querySelector("image")!;
    const scale = Number(/scale\(([\d.]+)\)/.exec(marker.getAttribute("transform")!)![1]);
    const reach = (polygon: Element) =>
      Math.max(
        ...polygon
          .getAttribute("points")!
          .split(" ")
          .map((point) => Math.hypot(...point.split(",").map(Number))),
      );
    return {
      gridHex: reach(host.querySelector("svg > g > polygon")!),
      hex: scale * (reach(outline) + Number(outline.getAttribute("stroke-width")) / 2),
      emblem: scale * Number(emblem.getAttribute("width")),
    };
  };

  it.each(["classic", "badges"] as const)(
    "draws its hex and its emblem at the size every other marker gets, in the %s look",
    (look) => {
      const sites = [draw(TileOccupier.DeepSite, "43", look), draw(TileOccupier.DeepSite, "44", look)].map(drawn);
      const army = drawn(draw(TileOccupier.ExplorerKnightT1, "45", look));
      const spire = drawn(draw(TileOccupier.Spire, "0", look));
      for (const site of sites) {
        expect(site).toEqual(army);
        expect(site).toEqual(spire);
        expect(site.hex).toBeLessThanOrEqual(site.gridHex);
        expect(site.hex).toBeGreaterThan(site.gridHex * 0.95);
      }
    },
  );

  it("dashes the edge of a held site no one defends", () => {
    const site = draw(TileOccupier.DeepSite, "43");
    expect(site).toContain('data-marker="flame" data-owner="enemy"');
    expect(site).toContain('stroke-dasharray="3.4 2.2"');
    expect(draw(TileOccupier.DeepSite, "44")).not.toContain("stroke-dasharray=");
    expect(draw(TileOccupier.RealmRegularLevel1, "42")).not.toContain("stroke-dasharray=");
  });

  it("paints markers after every terrain tile so a Deep site sits above its neighbouring hexes", () => {
    const markup = renderToStaticMarkup(
      <HexMinimap
        tiles={[
          { col: 0, row: 0, biome: 11, occupier_type: TileOccupier.DeepSite, occupier_id: "43" },
          { col: 1, row: 0, biome: 11 },
        ]}
        selectedHex={null}
        cameraTargetHex={null}
      />,
    );
    const lastTerrainPolygon = markup.indexOf('fill-opacity="0.92"', markup.indexOf('fill-opacity="0.92"') + 1);
    const markerIndex = markup.indexOf('data-marker="flame"');
    expect(lastTerrainPolygon).toBeGreaterThan(-1);
    expect(markerIndex).toBeGreaterThan(lastTerrainPolygon);
  });
});
