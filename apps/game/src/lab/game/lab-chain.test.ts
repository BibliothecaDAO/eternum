// @vitest-environment jsdom
import { expect, it, vi } from "vitest";

import { STANDING_PROMPTS } from "@realms-world/identity";

import { getOrCreateDeviceKey, readAccountDevices } from "@bibliothecadao/eternum";

import { identityClient } from "@/hooks/context/identity-session";
import { LAB_PLAYER, LAB_SIGN_IN_PROVIDERS } from "@/shell/lab/app-lab-fixtures";
import { NEWEST_NOTE_LINE } from "@/shell/news/newest-note";
import { LAB_GAME } from "@/testing/frontier/facts";
import { openDirectoryShard } from "@/runtime/world/shards";
import { getShardRpcProvider } from "@/utils/shard-rpc-provider";
import { installLabChain } from "./lab-chain";
import { LAB_SCENARIOS } from "./lab-games";
import { LAB_CHAIN_ID } from "./lab-shard";
import { NEIGHBOUR_REALM } from "./visit-scenario";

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
  const neighbours = await (await window.fetch(`${LAB_GAME.url}/games/${LAB_GAME.gameId}/aspects/2/members`)).json();
  expect(neighbours.members.map((member: { entity_id: string }) => member.entity_id)).toEqual([
    String(NEIGHBOUR_REALM),
  ]);
  expect(await identityClient.createInvite()).toEqual({
    code: `lab-aspect-${LAB_GAME.gameId}`,
    aspect: 1,
  });
});

it("opens a lab game with every standing prompt already answered when its scenario asks none", async () => {
  await installLabChain(LAB_SCENARIOS.spire!, Date.now());
  const { seen } = await identityClient.addOpeningProgress({}, null);
  expect(seen).toEqual(
    expect.arrayContaining([...STANDING_PROMPTS.filter((prompt) => prompt !== "whats-new"), NEWEST_NOTE_LINE]),
  );
});

it("answers the lab player's sign-in ways and devices, as Settings reads them", async () => {
  await installLabChain(LAB_SCENARIOS.spire!, Date.now());
  const shard = (await openDirectoryShard())!;
  const provider = getShardRpcProvider(shard.rpcUrl);
  expect(await identityClient.listSignInProviders()).toEqual(LAB_SIGN_IN_PROVIDERS);
  expect(await readAccountDevices(LAB_PLAYER, { ...shard, provider })).toEqual([
    getOrCreateDeviceKey(localStorage).publicKey,
  ]);
});
