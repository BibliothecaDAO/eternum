import { expect, it, vi } from "vitest";

import { LAB_GAME } from "@/testing/frontier/facts";
import { raceScenario } from "@/testing/frontier/race-scenario";
import { installLabChain } from "./lab-chain";

it("serializes /games and /api/directory cleanly when RaceRules and QuestRules are present", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ shard: { chainId: "0x1" } }), { status: 200 })),
  );
  await installLabChain(raceScenario, Date.now());
  const listed = (await (await window.fetch(`${LAB_GAME.url}/games`)).json()) as {
    games: {
      aspect_race: {
        finish_height: number;
        season_days: number;
        triumph_percents: Record<1 | 2 | 3 | 4, number>;
      } | null;
      quest_bonus_percent: number | null;
    }[];
  };
  expect(listed.games[0]?.aspect_race?.season_days).toBe(50);
  expect(listed.games[0]?.aspect_race?.finish_height).toEqual(expect.any(Number));
  expect(listed.games[0]?.aspect_race?.triumph_percents).toEqual({
    1: expect.any(Number),
    2: expect.any(Number),
    3: expect.any(Number),
    4: expect.any(Number),
  });
  expect(listed.games[0]?.quest_bonus_percent).toEqual(expect.any(Number));
  const directory = (await (await window.fetch("/api/directory")).json()) as {
    shard: { games: { aspect_race: { season_days: number } | null }[] };
  };
  expect(directory.shard.games[0]?.aspect_race?.season_days).toBe(listed.games[0]?.aspect_race?.season_days);
});
