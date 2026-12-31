import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { readDailyQuest, readExpeditionRules } from "@bibliothecadao/eternum";
import { NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { formatGain, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

const OWNER = 0x5eed0154n;
const NOW = 60;
const asked = vi.hoisted(() => ({ owners: [] as Array<string | undefined>, failed: false, revealAt: 30 }));

vi.mock("@/hooks/store/use-story-events-store", () => ({
  useStoryEvents: (_limit: number, _story: string | undefined, owner: string | undefined) => {
    asked.owners.push(owner);
    if (asked.failed) return { data: [], isPending: false, isSuccess: false, isError: true, refetch: vi.fn() };
    const theirs = owner !== undefined && BigInt(owner) === OWNER;
    return {
      data: theirs
        ? [
            {
              id: "reveal",
              event_id: "reveal",
              story: "ExplorationReward",
              owner: `0x${OWNER.toString(16)}`,
              timestampMs: asked.revealAt * 1_000,
              storyPayload: { resource_type: ResourcesIds.Essence, amount: String(1_200n * RESOURCE_PRECISION_BIGINT) },
            },
          ]
        : [],
      isPending: false,
      isSuccess: true,
      isError: false,
      holdsSince: 0,
      refetch: vi.fn(),
    };
  },
}));

const { words } = await import("@/ui/design-system/kit/words");
const { FrontierToday } = await import("./frontier-today");
const { DrawnSheet } = await import("@/testing/frontier/drawn-sheet");
const { InGame } = await import("@/testing/in-game");
const { questScenario } = await import("@/lab/game/quest-scenario");
const { chainOf } = await import("@/testing/frontier/facts");
const { onGameSecond } = await import("@/testing/chain-clock");

const RULES = {
  dayUnitSeconds: 100,
  seed: 1n,
  startMainAt: 0,
  scheduledEndAt: 21 * 20 * 14_400,
  endAt: 21 * 20 * 14_400,
} as never;
const WATCHED = { game_id: 1, entity_id: 7, owner: OWNER } as unknown as NativeRows["Structure"];

const inGame = (today: ReactNode, store: NativeFactStore) => (
  <InGame store={store}>
    <DrawnSheet place="underBar" />
    <QueryClientProvider client={new QueryClient()}>{today}</QueryClientProvider>
  </InGame>
);

const draw = (store = new NativeFactStore(), realm = WATCHED, own = false, now = NOW, rules = RULES) => {
  onGameSecond(now);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(inGame(<FrontierToday rules={rules} realm={realm} own={own} onClose={() => undefined} />, store)),
  );
  const gains = () => [...host.querySelectorAll("[data-total]")].map((cell) => cell.getAttribute("aria-label"));
  return {
    host,
    gains,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
};

afterEach(() => {
  asked.failed = false;
  asked.revealAt = 30;
});

it("shows a spectator what the watched realm's day earned, read from its owner's history", () => {
  const today = draw();
  expect(BigInt(asked.owners.at(-1)!)).toBe(OWNER);
  expect(today.gains()).toEqual(["Essence +1,200", `${words.labor} ${formatGain(0)}`, "Glory —"]);
  expect(today.host.querySelector(`[aria-label="${words.opening.week}"]`)).toBeNull();
  today.unmount();
});

it("leaves each gain unknown when the history read fails, never a zero", () => {
  asked.failed = true;
  const today = draw();
  expect(today.gains()).toEqual(["Essence —", "Labor —", "Glory —"]);
  today.unmount();
});

it("counts what the player's own quest paid today, and leaves a watched realm's to its history", () => {
  const [labor, essence] = [1_500n, 3_000n].map((amount) => amount * RESOURCE_PRECISION_BIGINT);
  const scenario = questScenario();
  const store = chainOf(scenario);
  const realm = { ...store.require("Structure", { game_id: 1, entity_id: 7 }), owner: OWNER };
  const { startsAt } = scenario;
  const rules = readExpeditionRules(store, 1) as never;
  const { day } = readDailyQuest(store, 1, 7, startsAt)!;
  asked.revealAt = startsAt;
  store.applyFacts([
    { model: "LaborGrant", key: "0xff10", value: { game_id: 1, home: 7, day, account: OWNER, amount: labor, essence } },
  ] as never);
  const own = draw(store, realm, true, startsAt, rules);
  expect(own.gains().slice(0, 2)).toEqual(["Essence +4,200", "Labor +1,500"]);
  own.unmount();
  const watched = draw(store, realm, false, startsAt, rules);
  expect(watched.gains()[0]).toBe("Essence +1,200");
  expect(watched.gains()[1]).toBe(`${words.labor} ${formatGain(0)}`);
  watched.unmount();
});
