import { AudioManager } from "@/audio/core/AudioManager";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { InGame } from "@/testing/in-game";

import { subscribeTriumphTroopVfx } from "@/three/effects/triumph-troop-vfx";
import { words } from "@/ui/design-system/kit/words";
import { useEventFeedStore } from "@/ui/features/event-feed/event-feed-store";
import { configManager, type ExpeditionRules } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { aspectName } from "@bibliothecadao/types";
import { raceScenario } from "@/lab/game/race-scenario";

import { dayClock } from "../hud/day-clock";
import { buildAspectTriumphs, triumphTimingLine } from "./aspect-status-model";
import { TriumphAnnouncements } from "./triumph-announcements";
import { TriumphMedallion } from "./triumph-medallion";

const context = { store: null as unknown as NativeFactStore, now: 0 };
const inGame = (ui: ReactNode) => <InGame store={context.store}>{ui}</InGame>;

function setupTriumphFixture() {
  const scenario = raceScenario(false);
  const { store, player, startsAt } = scenario;
  store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
  configManager.setActiveGame(1);
  const game = store.require("GameRegistry", { game_id: 1 });
  const slice = store.require("SliceRules", { game_id: 1 });
  const settlement = store.require("SettlementRules", { game_id: 1 });
  const rules: ExpeditionRules = {
    seed: game.seed,
    spacing: settlement.spacing,
    startMainAt: Number(game.start_main_at),
    endAt: Number(game.end_at),
    scheduledEndAt: Number(game.scheduled_end_at),
    dayUnitSeconds: slice.day_unit_seconds,
  };
  const home = store.require("Structure", { game_id: 1, entity_id: 7 });
  context.store = store;
  context.now = startsAt + 60;
  useChainTimeStore.getState().anchor({ timestamp: context.now * 1_000 });
  return { store, rules, home, startsAt };
}

beforeEach(() => {
  useEventFeedStore.setState({ notices: [] });
});

describe("Triumph medallion and announcements", () => {
  it("hides the Triumph medallion when no own Triumph runs today, and shows its time left, draining ring and effect when active", () => {
    const { store, rules, home } = setupTriumphFixture();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);

    act(() => root.render(inGame(<TriumphMedallion realm={home} rules={rules} size="lg" />)));
    expect(host.querySelector("[data-medallion]")).toBeNull();

    store.applyFacts([
      {
        model: "TriumphDay",
        key: store.wireKeyOf("TriumphDay", { game_id: 1, aspect: 1, stage: 2 })!,
        value: { game_id: 1, aspect: 1, stage: 2, day: 0 },
      },
    ]);
    act(() => root.render(inGame(<TriumphMedallion realm={home} rules={rules} size="lg" />)));
    const expectedLeft = words.dayLeftCompact(dayClock(rules, context.now).secondsLeft);
    const expectedRule = words.dayBanner.triumphRule[2](store.require("RaceRules", { game_id: 1 }).second_wind_percent);
    const expectedTip = words.triumph.hudPillLabel(
      words.aspectPage.triumph[2],
      expectedRule,
      words.triumph.activeLeft(expectedLeft),
    );
    const pill = host.querySelector<HTMLElement>("[data-medallion]");
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute("data-tone")).toBe("good");
    expect(pill?.textContent).toBe(expectedLeft);
    expect(pill?.querySelector("[data-fill-share]")?.getAttribute("data-fill-share")).toBe(
      String(Math.round(dayClock(rules, context.now).shareLeft! * 100)),
    );
    expect(pill?.getAttribute("data-tip")).toBe(expectedTip);
    expect(pill?.getAttribute("aria-label")).toBe(expectedTip);
    expect(pill?.querySelector('[role="tooltip"]')).toBeNull();

    act(() => root.unmount());
    host.remove();
  });

  it("keeps Triumph status neutral and omits ran-day copy when the day clock is unknown", () => {
    const chips = buildAspectTriumphs(
      [{ stage: 2, name: words.aspectPage.triumph[2], height: 4_000, rule: words.dayBanner.triumphRule[2](200) }],
      new Map([[2, 3]]),
      null,
    );
    expect(chips[0]?.status).toBe("unknown");
    expect(triumphTimingLine(chips[0]!)).toBeNull();
  });

  it("announces a rival's stage crossing as a notice and the player's own stage and active day as cards alone, one after the other as each card's time ends, and triggers troops-only VFX on activation", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { store, rules, home } = setupTriumphFixture();
    const play = vi.spyOn(AudioManager.getInstance(), "play");
    const vfxAspects: number[] = [];
    const unsub = subscribeTriumphTroopVfx((aspect) => vfxAspects.push(aspect));
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);

    act(() => root.render(inGame(<TriumphAnnouncements realm={home} rules={rules} />)));
    expect(host.querySelector("[data-triumph-banner]")).toBeNull();

    store.applyFacts([
      {
        model: "TriumphDay",
        key: "0x9911",
        value: { game_id: 1, aspect: 2, stage: 3, day: 1 },
      },
    ]);
    act(() => root.render(inGame(<TriumphAnnouncements realm={home} rules={rules} />)));
    expect(host.querySelector("[data-triumph-banner]")).toBeNull();
    const rivalNotice = useEventFeedStore
      .getState()
      .notices.find(
        (item) => item.title === words.triumph.stageFeedTitle(aspectName(2), 3, words.aspectPage.triumph[3]),
      );
    expect(rivalNotice).toBeDefined();

    store.applyFacts([{ model: "TriumphDay", key: "0x9912", value: { game_id: 1, aspect: 1, stage: 3, day: 1 } }]);
    act(() => root.render(inGame(<TriumphAnnouncements realm={home} rules={rules} />)));
    expect(host.querySelector('[data-triumph-banner="scheduled"]')?.textContent).toContain(words.aspectPage.triumph[3]);
    const notices = () => useEventFeedStore.getState().notices.map((notice) => notice.title);
    expect(notices()).toEqual([rivalNotice!.title]);

    store.applyFacts([
      {
        model: "TriumphDay",
        key: store.wireKeyOf("TriumphDay", { game_id: 1, aspect: 1, stage: 2 })!,
        value: { game_id: 1, aspect: 1, stage: 2, day: 0 },
      },
    ]);
    act(() => root.render(inGame(<TriumphAnnouncements realm={home} rules={rules} />)));
    expect(host.querySelector('[data-triumph-banner="scheduled"]')?.textContent).toContain(words.aspectPage.triumph[3]);
    expect(host.querySelector("[data-triumph-banner] button")).toBeNull();
    act(() => vi.advanceTimersByTime(5_000));
    const banner = host.querySelector('[data-triumph-banner="active"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain(words.aspectPage.triumph[2]);
    expect(banner?.querySelector('[role="tooltip"]')).toBeNull();
    expect(vfxAspects).toEqual([1]);
    expect(play.mock.calls.filter(([id]) => id === "aspect.triumph")).toHaveLength(2);
    play.mockRestore();
    expect(notices()).toEqual([rivalNotice!.title]);

    unsub();
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });
});
