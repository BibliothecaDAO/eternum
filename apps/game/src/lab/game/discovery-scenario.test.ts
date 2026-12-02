import { expect, it } from "vitest";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { getNeighborOffsets, TileOccupier } from "@bibliothecadao/types";

import { nativeBindings } from "@/runtime/world/native-bindings";
import { chainOf, type LabFact } from "@/testing/frontier/facts";
import { discoveryScenario } from "./discovery-scenario";

const EVENTS = new Set(nativeBindings.events.map((event) => event.name));
const factsOf = (answered: LabFact[]) => answered.filter(({ model }) => !EVENTS.has(model));

it("reveals a site the map has not drawn with each explore, the army staying where it stood", () => {
  const game = discoveryScenario();
  const chain = chainOf(game);
  const stands = chain.entityOccupancy(1, SPIRE_ARMY)!;
  const besideTheArmy = (direction: number) => {
    const offset = getNeighborOffsets(stands.row)[direction]!;
    return { col: stands.col + offset.i, row: stands.row + offset.j };
  };
  const revealed = (tile: { col: number; row: number }) =>
    Boolean(chain.get("TileOpt", { game_id: 1, alt: false, ...tile }));
  const fog = [0, 1, 2, 3, 4, 5].filter((direction) => !revealed(besideTheArmy(direction)));
  const found = fog.map((direction) => {
    const answered = game.answer(
      { kind: "Explore", fields: { explorer_id: String(SPIRE_ARMY), direction: String(direction) }, span: [] },
      chain,
      game.startsAt,
    );
    chain.applyFacts(factsOf(answered) as never);
    const tile = besideTheArmy(direction);
    return {
      revealed: revealed(tile),
      held: [...chain.rows("TileOccupancy")].find((row) => row.col === tile.col && row.row === tile.row)?.category,
    };
  });

  expect(found).toEqual([
    { revealed: true, held: TileOccupier.Camp },
    { revealed: true, held: TileOccupier.Shrine },
    { revealed: true, held: TileOccupier.Well },
  ]);
  expect(chain.entityOccupancy(1, SPIRE_ARMY)).toMatchObject({ col: stands.col, row: stands.row });
});
