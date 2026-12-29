import { BUILDINGS_CENTER, orderAspect, ordersOfAspect } from "@bibliothecadao/types";
import { expect, it, vi } from "vitest";

import { readExpeditionRules, TileManager } from "@bibliothecadao/eternum";

import { identityClient } from "@/hooks/context/identity-session";
import { NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import { chainOf } from "@/testing/frontier/facts";
import { installLabChain } from "./lab-chain";
import { LAB_SCENARIOS } from "./lab-games";

// Each lab game writes its facts over the spire's: a row written twice under two keys stops the game from opening.
// The settle game's player has no realm until they found it.
it.each(Object.keys(LAB_SCENARIOS))("builds the %s lab game", (name) => {
  const scenario = LAB_SCENARIOS[name]!();
  const chain = chainOf(scenario);
  if (name === "settle" || name.startsWith("aspect-settle")) {
    expect(chain.get("Structure", { game_id: 1, entity_id: 7 })).toBeUndefined();
    chain.applyFacts(
      scenario.answer(
        {
          kind: "SettleSeason",
          fields: {},
          span: name.startsWith("aspect-settle") ? ["10", "1", "0", String(ordersOfAspect(3)[0]!.orderId)] : [],
        },
        chain,
        scenario.startsAt,
      ) as never,
    );
  }
  if (name.startsWith("aspect-settle")) {
    expect(chain.require("HomeAspect", { game_id: 1, home: 7 }).aspect).toBe(3);
    expect(chain.require("AspectMembers", { game_id: 1, aspect: 3 }).members).toBe(1);
  }
  expect(chain.require("Structure", { game_id: 1, entity_id: 7 }).entity_id).toBe(7n);
  const tiles = TileManager.forStructure(chain, {} as never, 7);
  expect(tiles.isHexOccupied({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] })).toBe(true);
  if (readExpeditionRules(chain, 1))
    for (const [, army] of chain.entries("ExplorerTroops"))
      if (army.troops.count > 0n)
        expect(
          chain.get("ArmyDay", { game_id: 1, explorer_id: army.explorer_id }),
          `army ${army.explorer_id}`,
        ).toBeDefined();
});

it("gives a realm an Order of the Aspect it stands under, as founding does", () => {
  const chain = chainOf(LAB_SCENARIOS["stamina-wind"]!());
  const { aspect } = chain.require("HomeAspect", { game_id: 1, home: 7 });
  const { metadata } = chain.require("Structure", { game_id: 1, entity_id: 7 });
  expect(orderAspect(metadata.order)).toBe(aspect);
});

it("leaves the Starknet Bunker ask unseen only in the lab game whose scenario asks for it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ shard: { chainId: "0x1" } }), { status: 200 })),
  );
  await installLabChain(LAB_SCENARIOS["bunker-ask"]!, Date.now());
  const { seen } = await identityClient.addOpeningProgress({}, null);
  expect(seen).toContain(NEWEST_NOTE_LINE);
  expect(seen).not.toContain("starknet-bunker-ask");
});
