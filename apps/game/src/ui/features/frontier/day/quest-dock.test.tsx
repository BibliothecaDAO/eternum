import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameProvider } from "@/hooks/context/game-context";
import { chainOf } from "@/testing/frontier/facts";
import { questScenario } from "@/testing/frontier/quest-scenario";
import { dayAtIndex, readDailyQuest, readExpeditionRules, realmAspect, ResourceManager } from "@bibliothecadao/eternum";
import { frontierSeasonOnePreset } from "../../../../../../../config/source/frontier/season-one";
import {
  aspectName,
  aspects,
  type AspectId,
  orderAspect,
  questCatalog,
  questLine,
  RealmLevels,
  ResourcesIds,
  worldBanes,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { nativeBaneConstants, nativeQuestConstants, safeInteger } from "@bibliothecadao/eternum/game-client";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { useBaneToday } from "./bane-face";
import { questSpeaker, QuestDock } from "./quest-dock";
import { DailyQuestChip } from "../hud/daily-quest-chip";
import { resolveAspectEmissary } from "../tutorial/aspect-emissaries";
import { CANCEL, DAY_BANNER_WORDS } from "@/ui/design-system/kit/words";
import { HUD_QUERIES } from "@/tokens";

const BANE_DAY = frontierSeasonOnePreset.banes.quietDays;

const clock = vi.hoisted(() => ({ now: 350 }));
vi.mock("@/hooks/helpers/use-block-timestamp", () => ({ useNowSeconds: () => clock.now }));
vi.mock("@/sync/action-outcome", () => ({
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
  const draw = () => drawWith(<QuestDock realm={realm()} rules={readExpeditionRules(store, 1)!} layout="desktop" />);
  return { store, draw, drawWith, realm, submit, finish: () => finish({ transaction_hash: "0x123" }), scenario };
}

const collect = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Collect");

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
    expect(host.textContent).toContain("Collecting…");
    expect(host.querySelector('[aria-label="Collected"]')).toBeNull();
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
    expect(host.querySelector('[aria-label="Collected"]')).not.toBeNull();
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

function worldDay(aspect: AspectId = 2) {
  const fixtureGame = fixture();
  const { store } = fixtureGame;
  const registry = store.require("GameRegistry", { game_id: 1 });
  const rules = store.require("SliceRules", { game_id: 1 });
  const calendar = {
    seed: registry.seed,
    startMainAt: Number(registry.start_main_at),
    scheduledEndAt: Number(registry.scheduled_end_at),
    endAt: Number(registry.end_at),
    dayUnitSeconds: rules.day_unit_seconds,
  };
  const start = dayAtIndex(calendar, BANE_DAY).start;
  clock.now = start + 20;
  store.applyFacts([
    { model: "HomeAspect", key: "0xd000", value: { game_id: 1, home: 7, aspect } },
    { model: "AspectActivity", key: "0xd001", value: { game_id: 1, aspect, day: BANE_DAY - 1, active: 5 } },
    {
      model: "BaneRules",
      key: "0xd002",
      value: {
        game_id: 1,
        chance_step: frontierSeasonOnePreset.banes.chanceStep,
        quorum_percent: 40,
        beast_percent: 150,
        stamina_percent: 50,
        production_percent: 50,
        quest_counts: [3, 6, 9, 12, 20, 40, 60, 80, 2500, 6000, 10_000, 15_000],
      },
    },
    { model: "WorldBane", key: "0xd003", value: { game_id: 1, day: BANE_DAY, kind: nativeBaneConstants.ASH_FALL } },
    {
      model: "QuestProgress",
      key: "0xd004",
      value: { game_id: 1, home: 7, day: BANE_DAY, progress: 2500, completed_level: 1 },
    },
  ]);
  store.setSnapshot({ gameId: 1, complete: true, actor: fixtureGame.scenario.player, timestamp: clock.now });
  const grant = (model: "LaborGrant" | "BaneGrant", labor = 1000, essence = 1500) => ({
    model,
    key: "0xff10",
    value: {
      game_id: 1,
      home: 7,
      day: BANE_DAY,
      account: fixtureGame.scenario.player,
      amount: BigInt(labor) * RESOURCE_PRECISION_BIGINT,
      essence: BigInt(essence) * RESOURCE_PRECISION_BIGINT,
    },
  });
  const win = () =>
    store.applyFacts([
      {
        model: "BaneProgress",
        key: "0xd005",
        value: { game_id: 1, aspect, day: BANE_DAY, completed: 2, ended_at: start + 10 },
      },
    ]);
  return { ...fixtureGame, grant, win };
}
const collectAgain = () =>
  [...host.querySelectorAll("button")].find((button) => button.textContent === DAY_BANNER_WORDS.collectAgain);
const reward = (name: string) => host.querySelector(`[data-reward="${name}"]`)?.getAttribute("aria-label");

describe("bane collection", () => {
  it("collects the second world reward once after quorum and renders the actual clipped receipt", async () => {
    const game = worldDay();
    raiseToKingdom(game.store);
    game.store.applyFacts([game.grant("LaborGrant")]);
    game.draw();
    expect(collectAgain()).toBeUndefined();
    expect(host.querySelector('[aria-label="Collected"]')).not.toBeNull();
    act(game.win);
    expect(collectAgain()?.disabled).toBe(false);
    expect(reward("Labor")).toBe("8,000 Labor");
    await act(async () => collectAgain()!.click());
    expect(game.submit).toHaveBeenCalledTimes(1);
    expect(game.submit).toHaveBeenCalledWith(expect.objectContaining({ home: 7, day: BANE_DAY }));
    expect(host.textContent).toContain("Collecting…");
    await act(async () => {
      game.store.applyFacts([game.grant("BaneGrant", 250, 500)]);
      game.finish();
    });
    expect(host.querySelector('[aria-label="Collected"]')).not.toBeNull();
    expect(collectAgain()).toBeUndefined();
    expect(reward("Labor")).toBe("1,250 Labor");
    expect(reward("Essence")).toBe("2,000 Essence");
  });

  it("offers both rewards for a first collection after quorum and waits for both receipts", async () => {
    const game = worldDay();
    raiseToKingdom(game.store);
    game.win();
    game.draw();
    expect(collect()?.disabled).toBe(false);
    expect(reward("Labor")).toBe(DAY_BANNER_WORDS.rewardAmount(16_000, ResourcesIds.Labor));
    expect(reward("Essence")).toBe(DAY_BANNER_WORDS.rewardAmount(16_000, ResourcesIds.Essence));
    await act(async () => collect()!.click());
    expect(game.submit).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[aria-label="Collected"]')).toBeNull();
    await act(async () => {
      game.store.applyFacts([game.grant("LaborGrant"), game.grant("BaneGrant")]);
      game.finish();
    });
    expect(host.querySelector('[aria-label="Collected"]')).not.toBeNull();
    expect(collectAgain()).toBeUndefined();
    expect(reward("Labor")).toBe("2,000 Labor");
  });

  it("says the day's quest comes with the first transaction, inventing none, while the day's roll is not written", () => {
    const game = worldDay();
    game.store.applyFacts([{ model: "WorldBane", key: "0xd003", value: null }]);
    game.draw();
    expect(host.querySelector("[data-quest-undrawn]")?.textContent).toBe(DAY_BANNER_WORDS.undrawnLine);
    expect(host.textContent).not.toContain("Loading today's quest");
    expect(host.textContent).not.toContain("The Cull");
    expect(host.querySelector("[data-reward]")).toBeNull();
    expect(collect()).toBeUndefined();
    expect(collectAgain()).toBeUndefined();
  });

  it("names a team bane by the Aspect that cast it, over its quest, and grants no second reward when it ends", () => {
    const game = worldDay();
    const source = aspects.find((aspect) => aspect.id !== 2)!;
    game.store.applyFacts([
      { model: "FirstTeamBane", key: "0xd006", value: { game_id: 1, issued_day: 0 } },
      {
        model: "TeamBane",
        key: "0xd007",
        value: {
          game_id: 1,
          aspect: 2,
          day: BANE_DAY,
          issued_day: 0,
          source: source.id,
          quest: nativeQuestConstants.STAND,
        },
      },
      {
        model: "QuestProgress",
        key: "0xd004",
        value: { game_id: 1, home: 7, day: BANE_DAY, progress: 3, completed_level: 1 },
      },
      game.grant("LaborGrant"),
    ]);
    game.win();
    game.draw();
    expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
      `${DAY_BANNER_WORDS.teamBaneKicker}: ${DAY_BANNER_WORDS.teamBaneTitle(source.name)}`,
    );
    expect(host.querySelector(".emissary-dock__medallion")).toBeNull();
    expect(host.querySelector(".emissary-dock__portrait")?.getAttribute("data-icon")).toBe("bane-altar-curse");
    expect(host.querySelector("[data-bane-row]")?.textContent).toBe(
      `▾${DAY_BANNER_WORDS.heightChip}${DAY_BANNER_WORDS.baneLifted}`,
    );
    const stand = questCatalog.find((quest) => quest.id === nativeQuestConstants.STAND)!;
    expect(host.querySelector("[data-quest-objective]")?.textContent).toBe(`${stand.name} · ${questLine(stand, 3)}`);
    expect(host.textContent).not.toContain(DAY_BANNER_WORDS.twiceIfBroken);
    expect(host.querySelector('[aria-label="Collected"]')).not.toBeNull();
    expect(host.querySelector('[data-quest-check="lifted"]')?.textContent).toBe(DAY_BANNER_WORDS.baneLifted);
    expect(collectAgain()).toBeUndefined();
    expect(reward("Labor")).toBe("1,000 Labor");
  });

  it("gives every figure a bane cuts one line: the bane, what it cuts, by how much and until when, and none once broken", () => {
    const game = worldDay();
    const BaneLine = () => <output>{useBaneToday(game.realm())?.line ?? "none"}</output>;
    game.drawWith(<BaneLine />);
    expect(host.textContent).toMatch(/^Ash Fall: production 50% until broken or \d\d:\d\d$/);
    act(game.win);
    expect(host.textContent).toBe("none");
  });

  it("says when a world bane clears while the Aspect has not broken it", () => {
    const game = worldDay();
    game.draw();
    expect(host.querySelector("[data-bane-row]")?.textContent).toMatch(
      new RegExp(`^▾50% Production2× reward if broken${aspectName(2)} 0/2 · \\d+[hm]$`),
    );
  });

  it("shows a received sub-unit reward as less than one, never zero", () => {
    const game = worldDay();
    game.win();
    const bonus = game.grant("BaneGrant", 0, 0);
    game.store.applyFacts([
      game.grant("LaborGrant", 0, 0),
      { ...bonus, value: { ...bonus.value, amount: 500_000_000n, essence: 250_000_000n } },
    ]);
    game.draw();
    expect(host.querySelector('[aria-label="Collected"]')).not.toBeNull();
    expect(reward("Labor")).toBe("<1 Labor");
    expect(reward("Essence")).toBe("<1 Essence");
  });

  it("shows the Aspect in the orb's ring, counts the quest while running, and wears the golden check and data-cleared once completed on both phone and desktop", () => {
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
          [...host.querySelectorAll("[data-daily-quest-chip] .frontier-quest-orb__count")].map((badge) =>
            badge.hasAttribute("data-cleared")
              ? badge.querySelector("[data-icon]")?.getAttribute("data-icon")
              : badge.textContent,
          );
        const today = () => readDailyQuest(game.store, 1, safeInteger(game.realm().entity_id), clock.now)!;
        game.drawWith(<DailyQuestChip realm={game.realm()} />);
        expect(today().reading.known!.state).toBe("done");
        expect(host.querySelector("[data-daily-quest-chip] [data-icon]")?.getAttribute("data-icon")).toBe(
          resolveAspectEmissary(questSpeaker(today().reading.known, realmAspect(game.store, game.realm()))).portrait,
        );
        expect(chip()?.hasAttribute("data-cleared")).toBe(true);
        expect(chip()?.hasAttribute("data-ready")).toBe(true);
        expect(host.querySelector(".frontier-quest-orb__alert")).toBeNull();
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
        expect(chip()?.hasAttribute("data-cleared")).toBe(false);
        expect(chip()?.hasAttribute("data-ready")).toBe(false);
        expect(badges()).toEqual([DAY_BANNER_WORDS.fraction(0, safeInteger(running.target))]);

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
        expect(chip()?.hasAttribute("data-cleared")).toBe(true);
        expect(chip()?.hasAttribute("data-ready")).toBe(false);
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

  it.each([2, 3] as const)(
    "keeps World Bane and Team Bane heads free of player Aspect (%i) while keeping own Aspect on quorum and daily quests",
    (aspect) => {
      const ashFall = worldBanes.find((entry) => entry.id === nativeBaneConstants.ASH_FALL)!;
      const world = worldDay(aspect);
      world.draw();
      expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
        `${DAY_BANNER_WORDS.worldBaneKicker}: ${ashFall.name}`,
      );
      expect(host.querySelector(".emissary-dock__medallion")).toBeNull();
      expect(host.querySelector("[data-bane-row] [data-aspect-mark]")?.getAttribute("data-aspect-mark")).toBe(
        String(aspect),
      );
      act(() => root?.unmount());
      host.remove();

      const team = worldDay(aspect);
      const source = aspects.find((entry) => entry.id !== aspect)!;
      team.store.applyFacts([
        { model: "FirstTeamBane", key: "0xd006", value: { game_id: 1, issued_day: 0 } },
        {
          model: "TeamBane",
          key: "0xd007",
          value: {
            game_id: 1,
            aspect,
            day: BANE_DAY,
            issued_day: 0,
            source: source.id,
            quest: nativeQuestConstants.STAND,
          },
        },
        {
          model: "QuestProgress",
          key: "0xd004",
          value: { game_id: 1, home: 7, day: BANE_DAY, progress: 3, completed_level: 1 },
        },
      ]);
      team.draw();
      expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
        `${DAY_BANNER_WORDS.teamBaneKicker}: ${DAY_BANNER_WORDS.teamBaneTitle(source.name)}`,
      );
      expect(host.querySelector(".emissary-dock__medallion")).toBeNull();
      expect(host.querySelector("[data-bane-row] [data-aspect-mark]")?.getAttribute("data-aspect-mark")).toBe(
        String(aspect),
      );
      act(() => root?.unmount());
      host.remove();

      const daily = fixture();
      const homeAspectKey = [...daily.store.entries("HomeAspect")].find(([, row]) => row.home === 7n)?.[0] ?? "0xd010";
      daily.store.applyFacts([{ model: "HomeAspect", key: homeAspectKey, value: { game_id: 1, home: 7, aspect } }]);
      const reading = readDailyQuest(daily.store, 1, 7, clock.now)!.reading.known!;
      daily.draw();
      expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
        `${aspectName(aspect)}: ${DAY_BANNER_WORDS.questTitle(reading.quest.name)}`,
      );
      expect(host.querySelector(".emissary-dock__medallion [data-icon]")?.getAttribute("data-icon")).toBe(
        aspectMeaning(aspect),
      );
      daily.drawWith(<DailyQuestChip realm={daily.realm()} />);
      expect(host.querySelector("[data-daily-quest-chip] [data-icon]")?.getAttribute("data-icon")).toBe(
        resolveAspectEmissary(aspect).portrait,
      );
    },
  );

  it("renders a progress bar and green/yellow checks on the World Bane pill across running, part-done, lifted, and team-first states", () => {
    const game = worldDay(3);
    const chip = () => host.querySelector("[data-daily-quest-chip]")!;
    const share = () => host.querySelector<HTMLElement>(".frontier-quest-orb__share");
    const shareBar = () => host.querySelector<HTMLElement>(".frontier-quest-orb__share > i");

    game.store.applyFacts([
      {
        model: "QuestProgress",
        key: "0xd004",
        value: { game_id: 1, home: 7, day: BANE_DAY, progress: 1250, completed_level: 0 },
      },
    ]);
    game.drawWith(<DailyQuestChip realm={game.realm()} />);
    expect(share()?.getAttribute("data-share-tone")).toBe("bane");
    expect(shareBar()?.style.width).toBe("50%");
    expect(chip().hasAttribute("data-cleared")).toBe(false);
    expect(chip().hasAttribute("data-lifted")).toBe(false);
    expect(host.querySelector(".frontier-quest-orb__count")?.textContent).toBe(DAY_BANNER_WORDS.fraction(1250, 2500));

    act(() =>
      game.store.applyFacts([
        {
          model: "QuestProgress",
          key: "0xd004",
          value: { game_id: 1, home: 7, day: BANE_DAY, progress: 2500, completed_level: 1 },
        },
      ]),
    );
    expect(share()?.getAttribute("data-share-tone")).toBe("good");
    expect(shareBar()?.style.width).toBe("100%");
    expect(chip().hasAttribute("data-cleared")).toBe(true);
    expect(chip().hasAttribute("data-ready")).toBe(true);
    expect(chip().hasAttribute("data-lifted")).toBe(false);
    expect(host.querySelector(".frontier-quest-orb__alert")).toBeNull();
    expect(host.querySelector(".frontier-quest-orb__count[data-cleared]")).not.toBeNull();
    expect(host.querySelector(".frontier-quest-orb__count[data-lifted]")).toBeNull();
    expect(host.querySelector(".frontier-quest-orb__quorum")?.textContent).toContain("0/2");

    act(() => game.store.applyFacts([game.grant("LaborGrant")]));
    expect(chip().hasAttribute("data-ready")).toBe(false);
    expect(host.querySelector(".frontier-quest-orb__alert")).toBeNull();

    act(game.win);
    expect(share()?.getAttribute("data-share-tone")).toBe("both");
    expect(chip().hasAttribute("data-cleared")).toBe(true);
    expect(chip().hasAttribute("data-ready")).toBe(true);
    expect(chip().hasAttribute("data-lifted")).toBe(true);
    expect(host.querySelector(".frontier-quest-orb__alert")).toBeNull();
    expect(chip().getAttribute("data-tip")).toBe(DAY_BANNER_WORDS.baneLifted);
    expect(host.querySelector(".frontier-quest-orb__kicker")?.textContent).toBe(DAY_BANNER_WORDS.baneLiftedKicker);
    expect(host.querySelector(".frontier-quest-orb__count[data-cleared]")).not.toBeNull();
    expect(host.querySelector(".frontier-quest-orb__count[data-lifted]")).not.toBeNull();
    expect(host.querySelector(".frontier-quest-orb__quorum")).toBeNull();

    act(() =>
      game.store.applyFacts([
        {
          model: "QuestProgress",
          key: "0xd004",
          value: { game_id: 1, home: 7, day: BANE_DAY, progress: 1250, completed_level: 0 },
        },
      ]),
    );
    expect(share()?.getAttribute("data-share-tone")).toBe("bane");
    expect(shareBar()?.style.width).toBe("50%");
    expect(chip().hasAttribute("data-cleared")).toBe(false);
    expect(chip().hasAttribute("data-lifted")).toBe(true);
    expect(host.querySelector(".frontier-quest-orb__count[data-cleared]")).toBeNull();
    expect(host.querySelector(".frontier-quest-orb__count[data-lifted]")).not.toBeNull();
  });

  it("falls back to orderAspect when HomeAspect is absent and to teacherAspectOf only when unaligned", () => {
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
    game.drawWith(<QuestDock realm={realmWithOrder} rules={readExpeditionRules(game.store, 1)!} layout="desktop" />);
    expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
      `${aspectName(expectedOrderAspect)}: ${DAY_BANNER_WORDS.questTitle(reading.quest.name)}`,
    );
    game.drawWith(<DailyQuestChip realm={realmWithOrder} />);
    expect(host.querySelector("[data-daily-quest-chip] [data-icon]")?.getAttribute("data-icon")).toBe(
      resolveAspectEmissary(expectedOrderAspect).portrait,
    );
    expect(questSpeaker(undefined, null)).toBe(1);
    expect(questSpeaker(reading, null)).toBe(1);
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

    expect(reward("Fragments")).toBe(DAY_BANNER_WORDS.fragmentReward({ min: 40, max: 40 }));
    expect(host.querySelector("[data-quest-cap-warning]")?.textContent).toContain(
      DAY_BANNER_WORDS.storageOverflow({ labor: 12_000, essence: 0 }),
    );

    await act(async () => collect()!.click());
    expect(game.submit).not.toHaveBeenCalled();
    expect([...host.querySelectorAll("button")].find((b) => b.textContent === CANCEL)).toBeDefined();
    const confirm = () =>
      [...host.querySelectorAll("button")].find((b) => b.textContent === DAY_BANNER_WORDS.collectAnyway);
    expect(confirm()).toBeDefined();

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
    expect(confirm()).toBeUndefined();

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
    await act(async () => confirm()!.click());
    expect(game.submit).toHaveBeenCalledTimes(1);
    await act(async () => game.finish());
  });
});
