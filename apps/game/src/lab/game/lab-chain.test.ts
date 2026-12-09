// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

import { identityClient } from "@/hooks/context/identity-session";
import { NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import { LAB_GAME } from "@/testing/frontier/facts";
import { installLabChain } from "./lab-chain";
import { LAB_SCENARIOS } from "./lab-games";
import { LAB_CHAIN_ID } from "./lab-shard";

it("lets no route open the game before the tab answers the lab's directory, however many ask for the install", async () => {
  // The network's directory, as the live one answers: no lab shard on it.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ shard: { chainId: "0x1" } }), { status: 200 })),
  );
  // A reloaded lab route installs the chain, and React runs its effect twice in dev: the second ask must wait too.
  const first = installLabChain(LAB_SCENARIOS.visit!, Date.now());
  const second = await installLabChain(LAB_SCENARIOS.visit!, Date.now());
  const directory = (await (await window.fetch("/api/directory")).json()) as { shard: { chainId: string } };
  expect(directory.shard.chainId).toBe(LAB_CHAIN_ID);
  expect(await first).toBe(second);
  const board = await (await window.fetch(`${LAB_GAME.url}/games/${LAB_GAME.gameId}/leaderboard`)).json();
  expect(board).toEqual({ game_id: String(LAB_GAME.gameId), mode: "frontier", entries: second.board });
  expect(board.entries.map((entry: { structure_id: string }) => entry.structure_id)).toHaveLength(2);
  expect(await identityClient.createInvite()).toEqual({
    code: `lab-aspect-${LAB_GAME.gameId}`,
    aspect: 1,
  });
  expect((await identityClient.addOpeningProgress({}, null)).seen).toContain("starknet-bunker-ask");
});

it("leaves the Starknet Bunker ask unseen only in the lab game whose scenario asks for it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ shard: { chainId: "0x1" } }), { status: 200 })),
  );
  sessionStorage.clear();
  vi.resetModules();
  const lab = await import("./lab-chain");
  const games = await import("./lab-games");
  const identity = await import("@/hooks/context/identity-session");
  await lab.installLabChain(games.LAB_SCENARIOS["bunker-ask"]!, Date.now());
  const { seen } = await identity.identityClient.addOpeningProgress({}, null);
  expect(seen).toContain(NEWEST_NOTE_LINE);
  expect(seen).not.toContain("starknet-bunker-ask");
});
