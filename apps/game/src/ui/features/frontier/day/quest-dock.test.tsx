import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { drawFramePlaceInTestPage, picturesInFramePlace } from "@/testing/game-interface";
import { onGameSecond } from "@/testing/chain-clock";
import { chainOf } from "@/testing/frontier/facts";
import { questScenario } from "@/lab/game/quest-scenario";
import { configManager, questRewardOverflow, readDailyQuest, ResourceManager } from "@bibliothecadao/eternum";
import {
  type AspectId,
  orderAspect,
  rankName,
  RealmLevels,
  RESOURCE_PRECISION_BIGINT,
  ResourcesIds,
} from "@bibliothecadao/types";
import { safeInteger } from "@bibliothecadao/eternum/game-client";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { QuestDock } from "./quest-dock";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { hudLook } from "@/three/ui/hud-look";
import type { QuestView } from "../frame/top-bar";
import { useQuestView } from "../frame/use-quest-view";
import { dayQuestFace } from "./day-quest-face";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const NOW = 350;
vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<{ transaction_hash: string }>) => (await sent).transaction_hash,
}));

let root: Root | undefined;
let host: HTMLDivElement;
let frame: ReturnType<typeof drawFramePlaceInTestPage> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  frame?.close();
});

function fixture() {
  onGameSecond(NOW);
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
  frame?.close();
  frame = drawFramePlaceInTestPage("quest", { phone: false });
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
  const draw = () => drawWith(<QuestDock realm={realm()} />);
  return { store, draw, drawWith, realm, submit, finish: () => finish({ transaction_hash: "0x123" }), scenario };
}

const LOOK = hudLook("frontier", true);
let orb: QuestView | null = null;
const QuestOrb = ({ realm }: { realm: NativeRows["Structure"] }) => {
  orb = useQuestView(realm, LOOK);
  return null;
};

const collect = () =>
  [...frame!.surface.querySelectorAll("button")].find((button) => button.textContent === words.dayBanner.claim);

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
    expect(frame!.surface.textContent).toContain(words.dayBanner.claiming);
    expect(frame!.surface.querySelector("[data-quest-check]")).toBeNull();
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
    expect(frame!.surface.querySelector("[data-quest-check]")).not.toBeNull();
    expect(collect()).toBeUndefined();
    expect(game.submit).toHaveBeenCalledTimes(1);
  });

  it("offers no Collect until a complete snapshot establishes the missing receipt and bonus", () => {
    const game = fixture();
    game.store.setSnapshot({ gameId: 1, actor: game.scenario.player, complete: false, timestamp: 350 });
    game.draw();
    expect(frame!.surface.textContent).toContain("Loading today's quest");
    expect(collect()).toBeUndefined();
    act(() => game.store.setSnapshot({ gameId: 1, actor: game.scenario.player, complete: true, timestamp: 350 }));
    expect(collect()?.disabled).toBe(false);
  });
});

const reward = (name: string) => frame!.surface.querySelector(`[data-reward="${name}"]`)?.getAttribute("aria-label");

const drawsAspect = (aspect: AspectId) =>
  picturesInFramePlace("quest", { phone: false }).includes(iconUrl(aspectMeaning(aspect)));

describe("the quest's reward and orb", () => {
  it("shows a received sub-unit reward as less than one, never zero", () => {
    const game = fixture();
    const { day } = readDailyQuest(game.store, 1, 7, NOW)!;
    game.store.applyFacts([
      {
        model: "LaborGrant",
        key: "0xff10",
        value: { game_id: 1, home: 7, day, account: game.scenario.player, amount: 500_000_000n, essence: 250_000_000n },
      },
    ]);
    game.draw();
    expect(frame!.surface.querySelector("[data-quest-check]")).not.toBeNull();
    expect(reward("Labor")).toBe("<1 Labor");
    expect(reward("Essence")).toBe("<1 Essence");
    expect(frame!.surface.querySelector('[data-reward="Labor"]')?.textContent).toBe("<1");
    expect(frame!.surface.querySelector('[data-reward="Essence"]')?.textContent).toBe("<1");
  });

  it("shows the quest's target in the orb, counts it while running, turns green once completed and gold once collected", () => {
    const game = fixture();
    const today = () => readDailyQuest(game.store, 1, safeInteger(game.realm().entity_id), NOW)!;
    game.drawWith(<QuestOrb realm={game.realm()} />);
    expect(today().reading.known!.state).toBe("done");
    expect(orb).toMatchObject({
      iconUrl: dayQuestFace(today().reading.known!.quest.id).iconUrl,
      standing: "completed",
      color: LOOK.tone.good,
      waits: true,
      badge: { value: words.dayBanner.claim },
    });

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
    expect(orb).toMatchObject({
      standing: "running",
      waits: false,
      badge: { value: words.dayBanner.fraction(0, safeInteger(running.target)) },
    });

    act(() => game.store.applyFacts([{ model: "QuestProgress", key, value: progress }] as never));
    act(() =>
      game.store.applyFacts(
        game.scenario.answer(
          { kind: "ClaimDailyQuest", fields: { home: "7", day: String(today().day) }, span: [] },
          game.store,
          NOW,
        ) as never,
      ),
    );
    expect(today().reading.known!.state).toBe("collected");
    expect(orb).toMatchObject({ standing: "collected", color: LOOK.tone.gold, waits: false, badge: { icon: "check" } });
  });

  it.each([2, 3] as const)("puts the player's own Aspect (%i) on the daily quest", (aspect) => {
    const game = fixture();
    const key = [...game.store.entries("HomeAspect")].find(([, row]) => row.home === 7n)?.[0] ?? "0xd010";
    game.store.applyFacts([{ model: "HomeAspect", key, value: { game_id: 1, home: 7, aspect } }]);
    const reading = readDailyQuest(game.store, 1, 7, NOW)!.reading.known!;
    game.draw();
    expect(frame!.surface.querySelector("[data-daily-quest]")?.getAttribute("aria-label")).toBe(
      `${words.dayBanner.quest}: ${reading.quest.name}`,
    );
    expect(drawsAspect(aspect)).toBe(true);
    expect(frame!.surface.textContent).toContain(words.dayBanner.questFrom(aspect).toUpperCase());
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
    const reading = readDailyQuest(game.store, 1, 7, NOW)!.reading.known!;
    game.drawWith(<QuestDock realm={realmWithOrder} />);
    expect(frame!.surface.querySelector("[data-daily-quest]")?.getAttribute("aria-label")).toBe(
      `${words.dayBanner.quest}: ${reading.quest.name}`,
    );
    expect(drawsAspect(expectedOrderAspect)).toBe(true);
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
    expect(frame!.surface.querySelector("[data-quest-cap-warning]")?.textContent).toContain(
      words.dayBanner.storageOverflow({ labor: 1_500, essence: 0 }),
    );

    await act(async () => collect()!.click());
    expect(game.submit).not.toHaveBeenCalled();
    const cancel = () => [...frame!.surface.querySelectorAll("button")].find((b) => b.textContent === words.cancel);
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
    expect(frame!.surface.querySelector("[data-quest-cap-warning]")).toBeNull();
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

  it.each([
    { labor: 4_000, line: "the upgrade first" },
    { labor: 1_000_000, line: "the full storage" },
  ])("warns of $line when City costs $labor Labor and the reward does not fit", ({ labor }) => {
    const game = fixture();
    configManager.setActiveGame(1);
    configManager.setStore(game.store);
    const holding = (resource_type: ResourcesIds, balance: bigint) => ({
      model: "ResourceBalance",
      key: game.store.wireKeyOf("ResourceBalance", { game_id: 1, entity_id: 7, resource_type })!,
      value: { game_id: 1, entity_id: 7, resource_type, balance },
    });
    const cityCosts = {
      model: "UpgradeRecipe",
      key: game.store.wireKeyOf("UpgradeRecipe", { game_id: 1, level: RealmLevels.City }) ?? "0xe103",
      value: {
        game_id: 1,
        level: RealmLevels.City,
        costs: [{ resource_type: ResourcesIds.Labor, amount: BigInt(labor) * RESOURCE_PRECISION_BIGINT }],
      },
    };
    const [key, home] = [...game.store.entries("Structure")].find(([, row]) => row.entity_id === 7n)!;
    const settlement = { ...home, base: { ...home.base, level: RealmLevels.Settlement } };
    game.store.applyFacts([{ model: "Structure", key, value: settlement }] as never);
    const full = new ResourceManager(game.store, 7).storeLimit(ResourcesIds.Labor)!;
    game.store.applyFacts([holding(ResourcesIds.Labor, full), cityCosts] as never);
    game.draw();
    const lost = questRewardOverflow(
      game.store,
      1,
      7,
      readDailyQuest(game.store, 1, 7, NOW)!.reading.known!.reward,
      NOW,
    );
    expect(lost.labor).toBeGreaterThan(0);
    const canPay = labor < Number(full / RESOURCE_PRECISION_BIGINT);
    expect(frame!.surface.querySelector("[data-quest-cap-warning]")?.textContent).toBe(
      canPay
        ? words.dayBanner.upgradeBeforeClaim(rankName(RealmLevels.City), lost)
        : words.dayBanner.storageOverflow(lost),
    );
  });
});
