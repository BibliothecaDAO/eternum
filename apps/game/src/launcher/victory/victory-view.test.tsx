import { formatOrdinal, sharedWords, VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { words } from "@/ui/design-system/kit/words";

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test" }),
}));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";

import { ISLANDS_PATH } from "../places-route";
import { VictoryView } from "./victory-view";

const CHAIN = "0x5245414c4d53";
const REALMS_ID = "0x2";
const GUARDIAN = { accountClassHash: "0x4", approver: "0x3" };
const OWN = realmsAccountAddress(REALMS_ID, GUARDIAN.accountClassHash, GUARDIAN.approver);
const SEATED = ["0xa1", OWN, "0xc3"];
const shown = { status: "Settled", points: {} as Record<string, bigint> };

const directory = () => ({
  shard: {
    url: "https://herald.test",
    chainId: CHAIN,
    manifest: null,
    games: [
      {
        game_id: 10,
        mode: "blitz",
        status: shown.status,
        clock: { start_settling_at: 0, start_main_at: 300, end_at: 3900, scheduled_end_at: 3900 },
      },
    ],
  },
});

const rows = (values: object[]) => values.map((value, index) => ({ key: String(index), value }));
const snapshot = () => ({
  game_id: "10",
  confirmed_block: 1,
  models: [
    { model: "PlayerEntry", rows: rows(SEATED.map((player) => ({ game_id: "0xa", owner: player, player }))) },
    {
      model: "BlitzPoints",
      rows: rows(
        Object.entries(shown.points).map(([player, points]) => ({
          game_id: "0xa",
          player,
          points: `0x${points.toString(16)}`,
        })),
      ),
    },
  ],
});

beforeEach(() => {
  shown.status = "Settled";
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: REALMS_ID },
      user: { id: REALMS_ID, realmsId: REALMS_ID, address: null, name: "player", email: "player@test" },
    },
  });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, () => object> = {
      "/api/directory": directory,
      "/api/directory/history": () => ({ games: [], next: null, failures: [] }),
      "/api/guardian": () => GUARDIAN,
      "/games/10/snapshot": snapshot,
    };
    return Response.json(answers[pathname]?.() ?? { profiles: {} });
  });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const VICTORY = words.fightResult.victory.toUpperCase();
const BLITZ = sharedWords.gameModeNames.blitz.toUpperCase();
const unit = BigInt(VICTORY_POINTS_MULTIPLIER);

const open = async (width?: number) => {
  const { page } = await openLauncherPage(
    { "/results/:id": <VictoryView /> },
    { at: `/results/${CHAIN}-10`, width, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says, address: () => page.querySelector("[data-where]")?.textContent };
};

it.each([1440, 390])(
  "cheers the winner with their place and points, and leads back to the islands, at %s wide",
  async (width) => {
    shown.points = { "0xa1": 250n * unit, [OWN]: 1_255n * unit };
    const { page, says, address } = await open(width);
    await says(VICTORY);
    await says(formatOrdinal(1));
    await says("1,255");
    expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    await press(page, words.launcherVictory.playAgain);
    expect(address()).toBe(ISLANDS_PATH);
  },
);

it("names the game, never a victory, to a player who came second", async () => {
  shown.points = { "0xa1": 250n * unit, [OWN]: 5n * unit };
  const { page, says } = await open();
  await says(formatOrdinal(2));
  expect(page.textContent).toContain(BLITZ);
  expect(page.textContent).not.toContain(VICTORY);
});

it("gives no victory to a player who scored nothing, though all share the first place", async () => {
  shown.points = {};
  const { page, says } = await open();
  await says(formatOrdinal(1));
  expect(page.textContent).not.toContain(VICTORY);
});

it("lists every seated player by points, equal points on one place", async () => {
  shown.points = { "0xa1": 5n * unit, [OWN]: 5n * unit };
  const { page, says } = await open();
  await says(formatOrdinal(1));
  await press(page, words.app.results);
  const places = [...dialogIn(page)!.querySelectorAll("li, [role=listitem]")].map((row) => row.textContent);
  expect(places.map((line) => line?.match(/\d+(?:st|nd|rd|th)/)?.[0])).toEqual([1, 1, 3].map(formatOrdinal));
});

it("waits for an ended match to settle, as its last points are paid then", async () => {
  shown.status = "Ended";
  const { page, says } = await open();
  await says(words.result.counting);
  expect(page.textContent).not.toContain(formatOrdinal(1));
});
