import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { chainOf } from "@/testing/frontier/facts";
import { questScenario } from "@/lab/game/quest-scenario";
import { readDailyQuest, ResourceManager } from "@bibliothecadao/eternum";
import { orderAspect, RealmLevels, ResourcesIds } from "@bibliothecadao/types";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { QuestDock } from "./quest-dock";
import { DailyQuestChip } from "../hud/daily-quest-chip";
import { dayQuestFace } from "./day-quest-face";
import { words } from "@/ui/design-system/kit/words";
import { HUD_QUERIES } from "@/tokens";

const clock = vi.hoisted(() => ({ now: 350 }));
vi.mock("@/hooks/helpers/use-block-timestamp", () => ({ useNowSeconds: () => clock.now }));
vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<{ transaction_hash: string }>) => (await sent).transaction_hash,
}));

let root: Root | undefined;
let host: HTMLDivElement;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  clock.now = 350;
});

function fixture() {
  const scenario = questScenario();
  const store = chainOf(scenario);
  let finish!: (value: { transaction_hash: string }) => void;
  const submit = vi.fn(
    () =>
      new Promise<{ transaction_hash: string }>((resolve) => {
        finish = resolve;
      }),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const drawWith = (node: ReactNode) =>
    act(() =>
      root!.render(
        <GameProvider
          value={{ store, systemCalls: { claim_daily_quest: submit } } as unknown as GameClientSetup}
          account={{ address: scenario.player, account: { address: scenario.player } } as never}
        >
          {node}
        </GameProvider>,
      ),
    );
  const realm = () => store.require("Structure", { game_id: 1, entity_id: 7 });
  const draw = () => drawWith(<QuestDock realm={realm()} layout="desktop" />);
  return { store, draw, drawWith, realm, submit, finish: () => finish({ transaction_hash: "0x123" }), scenario };
}

const collect = () =>
  [...host.querySelectorAll("button")].find((button) => button.textContent === words.dayBanner.claim);

function raiseToKingdom(store: ReturnType<typeof fixture>["store"]) {
  const [key, structure] = [...store.entries("Structure")].find(([, row]) => row.entity_id === 7n)!;
  store.applyFacts([
    { model: "Structure", key, value: { ...structure, base: { ...structure.base, level: RealmLevels.Kingdom } } },
  ] as never);
}

describe("the quest dock", () => {
  it("submits once, keeps Collect busy, and renders only the received grant as collected", async () => {
    const game = fixture();
    raiseToKingdom(game.store);
    game.draw();
    expect(collect()?.disabled).toBe(false);
    await act(async () => {
      collect()!.click();
    });
    expect(game.submit).toHaveBeenCalledTimes(1);
    expect(game.submit).toHaveBeenCalledWith(expect.objectContaining({ home: 7, day: 0 }));
    expect(host.textContent).toContain(words.dayBanner.claiming);
    expect(host.querySelector("[data-quest-check]")).toBeNull();
    await act(async () => {
      game.store.applyFacts(
        game.scenario.answer(
          { kind: "ClaimDailyQuest", fields: { home: "7", day: "0" }, span: [] },
          game.store,
          350,
        ) as never,
      );
      game.finish();
    });
    expect(host.querySelector("[data-quest-check]")).not.toBeNull();
    expect(collect()).toBeUndefined();
    expect(game.submit).toHaveBeenCalledTimes(1);
  });

  it("offers no Collect until a complete snapshot establishes the missing receipt and bonus", () => {
    const game = fixture();
    game.store.setSnapshot({ gameId: 1, actor: game.scenario.player, complete: false, timestamp: 350 });
    game.draw();
    expect(host.textContent).toContain("Loading today's quest");
    expect(collect()).toBeUndefined();
    act(() => game.store.setSnapshot({ gameId: 1, actor: game.scenario.player, complete: true, timestamp: 350 }));
    expect(collect()?.disabled).toBe(false);
  });
});

const reward = (name: string) => host.querySelector(`[data-reward="${name}"]`)?.getAttribute("aria-label");

describe("the quest's reward and orb", () => {
  it("shows a received sub-unit reward as less than one, never zero", () => {
    const game = fixture();
    const { day } = readDailyQuest(game.store, 1, 7, clock.now)!;
    game.store.applyFacts([
      {
        model: "LaborGrant",
        key: "0xff10",
        value: { game_id: 1, home: 7, day, account: game.scenario.player, amount: 500_000_000n, essence: 250_000_000n },
      },
    ]);
    game.draw();
    expect(host.querySelector("[data-quest-check]")).not.toBeNull();
    expect(reward("Labor")).toBe("<1 Labor");
    expect(reward("Essence")).toBe("<1 Essence");
    expect(host.querySelector('[data-reward="Labor"]')?.textContent).toBe("<1");
    expect(host.querySelector('[data-reward="Essence"]')?.textContent).toBe("<1");
  });

  it("shows the quest's target in the orb, counts it while running, turns green once completed and gold once collected, on both phone and desktop", () => {
    const readState = (desktop: boolean) => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: desktop && query === HUD_QUERIES.desktop,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      try {
        const game = fixture();
        const chip = () => host.querySelector("[data-daily-quest-chip]");
        const badges = () =>
          [...host.querySelectorAll("[data-daily-quest-chip] [data-orb-badge]")].map((badge) =>
            badge.hasAttribute("data-settled")
              ? badge.querySelector("[data-icon]")?.getAttribute("data-icon")
              : badge.textContent,
          );
        const today = () => readDailyQuest(game.store, 1, safeInteger(game.realm().entity_id), clock.now)!;
        game.drawWith(<DailyQuestChip realm={game.realm()} />);
        expect(today().reading.known!.state).toBe("done");
        expect(host.querySelector("[data-daily-quest-chip] [data-icon]")?.getAttribute("data-icon")).toBe(
          dayQuestFace(today().reading.known!.quest.id).icon,
        );
        expect(chip()?.getAttribute("data-standing")).toBe("completed");
        expect(chip()?.hasAttribute("data-waits")).toBe(true);
        expect(badges()).toEqual(["check"]);

        const [key, progress] = [...game.store.entries("QuestProgress")].find(
          ([, row]) => Number(row.day) === today().day,
        )!;
        act(() =>
          game.store.applyFacts([
            { model: "QuestProgress", key, value: { ...progress, progress: 0, completed_level: 0 } },
          ] as never),
        );
        const running = today().reading.known!;
        expect(running.state).toBe("running");
        expect(chip()?.getAttribute("data-standing")).toBe("running");
        expect(chip()?.hasAttribute("data-waits")).toBe(false);
        expect(badges()).toEqual([words.dayBanner.fraction(0, safeInteger(running.target))]);

        act(() => game.store.applyFacts([{ model: "QuestProgress", key, value: progress }] as never));
        act(() =>
          game.store.applyFacts(
            game.scenario.answer(
              { kind: "ClaimDailyQuest", fields: { home: "7", day: String(today().day) }, span: [] },
              game.store,
              clock.now,
            ) as never,
          ),
        );
        expect(today().reading.known!.state).toBe("collected");
        expect(chip()?.getAttribute("data-standing")).toBe("collected");
        expect(chip()?.hasAttribute("data-waits")).toBe(false);
        expect(badges()).toEqual(["check"]);
        act(() => root?.unmount());
        host.remove();
      } finally {
        vi.unstubAllGlobals();
      }
    };

    readState(false);
    readState(true);
  });

  it.each([2, 3] as const)("puts the player's own Aspect (%i) on the daily quest", (aspect) => {
    const game = fixture();
    const key = [...game.store.entries("HomeAspect")].find(([, row]) => row.home === 7n)?.[0] ?? "0xd010";
    game.store.applyFacts([{ model: "HomeAspect", key, value: { game_id: 1, home: 7, aspect } }]);
    const reading = readDailyQuest(game.store, 1, 7, clock.now)!.reading.known!;
    game.draw();
    expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
      `${words.dayBanner.quest}: ${reading.quest.name}`,
    );
    expect(host.querySelector("aside [data-aspect-mark]")?.getAttribute("data-aspect-mark")).toBe(String(aspect));
  });

  it("falls back to orderAspect when HomeAspect is absent", () => {
    const game = fixture();
    for (const [key, row] of [...game.store.entries("HomeAspect")]) {
      if (row.home === 7n) game.store.applyFacts([{ model: "HomeAspect", key, value: null }] as never);
    }
    const expectedOrderAspect = orderAspect(2)!;
    const realmWithOrder = {
      ...game.realm(),
      metadata: { ...game.realm().metadata, order: 2 },
    };
    const reading = readDailyQuest(game.store, 1, 7, clock.now)!.reading.known!;
    game.drawWith(<QuestDock realm={realmWithOrder} layout="desktop" />);
    expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
      `${words.dayBanner.quest}: ${reading.quest.name}`,
    );
    expect(host.querySelector("aside [data-aspect-mark]")?.getAttribute("data-aspect-mark")).toBe(
      String(expectedOrderAspect),
    );
  });

  it("displays Seal + Welcome Pack Fragments and requires two-tap confirmation when Labor is at storage cap", async () => {
    const game = fixture();
    const laborEntry = [...game.store.entries("ResourceBalance")].find(
      ([, row]) => row.entity_id === 7n && row.resource_type === ResourcesIds.Labor,
    )!;
    raiseToKingdom(game.store);
    const full = new ResourceManager(game.store, 7).storeLimit(ResourcesIds.Labor)!;
    game.store.applyFacts([
      { model: "Seal", key: "0xe101", value: { game_id: 1, account: game.scenario.player, granted_at: 100 } },
      { model: "QuestBoost", key: "0xe102", value: { game_id: 1, account: game.scenario.player, expires_at: 999 } },
      {
        model: "ResourceBalance",
        key: laborEntry[0],
        value: { ...laborEntry[1], balance: full },
      },
    ] as never);
    game.draw();

    expect(reward("Fragments")).toBe(words.dayBanner.fragmentReward({ min: 40, max: 40 }));
    expect(host.querySelector("[data-quest-cap-warning]")?.textContent).toContain(
      words.dayBanner.storageOverflow({ labor: 1_500, essence: 0 }),
    );

    await act(async () => collect()!.click());
    expect(game.submit).not.toHaveBeenCalled();
    const cancel = () => [...host.querySelectorAll("button")].find((b) => b.textContent === words.cancel);
    expect(cancel()).toBeDefined();
    expect(collect()?.disabled).toBe(false);

    act(() =>
      game.store.applyFacts([
        {
          model: "ResourceBalance",
          key: laborEntry[0],
          value: { ...laborEntry[1], balance: 0n },
        },
      ] as never),
    );
    expect(host.querySelector("[data-quest-cap-warning]")).toBeNull();
    expect(cancel()).toBeUndefined();

    act(() =>
      game.store.applyFacts([
        {
          model: "ResourceBalance",
          key: laborEntry[0],
          value: { ...laborEntry[1], balance: full },
        },
      ] as never),
    );
    await act(async () => collect()!.click());
    expect(game.submit).not.toHaveBeenCalled();
    expect(cancel()).toBeDefined();
    await act(async () => collect()!.click());
    expect(game.submit).toHaveBeenCalledTimes(1);
    await act(async () => game.finish());
  });
});
