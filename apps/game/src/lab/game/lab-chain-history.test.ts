import { expect, it, vi } from "vitest";

import { LAB_GAME } from "@/testing/frontier/facts";
import { dayTurnScenario } from "@/testing/frontier/day-turn-scenario";
import { installLabChain } from "./lab-chain";

it("pages the lab's history newest first by its cursor, as Herald does, and refuses an offset", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ shard: { chainId: "0x1" } }), { status: 200 })),
  );
  await installLabChain(dayTurnScenario("live"), Date.now());
  const history = `${LAB_GAME.url}/games/${LAB_GAME.gameId}/history`;
  const read = async (query: string) => (await window.fetch(`${history}?${query}`)).json();
  const whole = await read("limit=500");
  const walked: { block_number: number; transaction_index: number; event_index: number }[] = [];
  for (let before = ""; ; ) {
    const page = await read(`limit=50${before && `&before=${before}`}`);
    walked.push(...page.items);
    if (!page.next_cursor) break;
    before = page.next_cursor;
  }
  expect(whole.next_cursor).toBeNull();
  expect(walked.length).toBeGreaterThan(50);
  expect(walked).toEqual(whole.items);
  const positions = walked.map((event) => [event.block_number, event.transaction_index, event.event_index]);
  expect(positions).toEqual(positions.toSorted((a, b) => b[0]! - a[0]! || b[1]! - a[1]! || b[2]! - a[2]!));
  await expect(read("limit=50&offset=50")).rejects.toThrow("Herald history pages by before=<next_cursor>, not offset");
});
