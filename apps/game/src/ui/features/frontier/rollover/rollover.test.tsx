import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { dayOf } from "@bibliothecadao/eternum";

import { DAY_END_TIMING, RESTING, useDayEndStore, type DayEndPhase } from "@/hooks/store/use-day-end-store";

import { seenText } from "@/testing/frontier/drawn-sheet";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { buttonSaying } from "@/testing/launcher-page";
import { seeInterfaceFrame } from "@/testing/seen-frame";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { colorOf, column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";

import { endedDay } from "../hud/day-clock";
import { DayEnd } from "./day-end";
import { type ShownSummary, dayEndScreen } from "./day-end-screen";
import { HUD_SHEET } from "@/tokens";
import { words } from "@/ui/design-system/kit/words";

const LOOK = hudLook("frontier", true);
const NIGHT = colorOf(HUD_SHEET.night);

describe("the day's end", () => {
  const rules = {
    dayUnitSeconds: 4 * 3_600,
    seed: 1n,
    startMainAt: 0,
    scheduledEndAt: 21 * 20 * 14_400,
    endAt: 21 * 20 * 14_400,
  };

  it("finds the day that ended last and its bounds, and none on the season's first day or once the season is over", () => {
    const first = dayOf(rules, 0)!;
    const second = dayOf(rules, first.end)!;
    expect(endedDay(rules, second.start + 60)).toEqual({ day: 1, start: first.start, end: first.end });
    expect(endedDay(rules, 60)).toBeNull();
    // The season ended with day 1: its turn and every later one end no day.
    expect(endedDay({ ...rules, endAt: first.end }, second.start + 60)).toBeNull();
    expect(endedDay({ ...rules, endAt: first.end }, second.end + 60)).toBeNull();
  });

  const summary: ShownSummary = {
    endedDay: 12,
    newDay: 13,
    gains: { reveals: 31, cleared: 3, essence: 6_400, labor: undefined, glory: 900 },
    history: "whole",
    lines: [],
    onRetry: () => {},
    onShare: () => {},
    onContinue: () => {},
    takesPress: true,
  };
  const surfaceOf = (phase: DayEndPhase, shown: ShownSummary | null, skip = () => {}) => {
    giveTestPageAnInterfaceSurface();
    const surface = document.createElement("div");
    document.body.append(surface);
    const page = { width: 390, height: 844, headInset: 0, footInset: 0 };
    const view = new UiView(surface, kitOf(LOOK).viewStyle);
    onTestFinished(() => {
      view.dispose();
      surface.remove();
    });
    view.show(() => column([dayEndScreen(phase, shown, skip, LOOK, page)], page));
    return surface;
  };

  it("tells the day done in three numbers, then Share and Begin", () => {
    const onContinue = vi.fn();
    const surface = surfaceOf("summary", { ...summary, onContinue });
    const card = surface.querySelector("section[aria-label='Day 12 complete']")!;
    expect([...card.querySelectorAll("[data-total]")].map((cell) => cell.textContent)).toEqual([
      "+6,400Essence",
      "—Labor",
      "900Glory",
    ]);
    expect(card.querySelector("[data-day-lines]")).toBeNull();
    const buttons = [...card.querySelectorAll("button")];
    expect(buttons[0]?.getAttribute("aria-label")).toBe(words.close);
    expect(buttons.slice(1).map(seenText)).toEqual([words.dayShare.share, words.dayDone.beginDay(13)]);
    buttons[2]!.click();
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("begins the new day on the system Back, as its button does, and never on Escape", async () => {
    const onContinue = vi.fn();
    surfaceOf("summary", { ...summary, onContinue });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(onContinue).not.toHaveBeenCalled();
    window.history.back();
    await vi.waitFor(() => expect(onContinue).toHaveBeenCalledOnce());
  });

  it("takes no press in its first half second, when a press meant for the map would close it", () => {
    vi.useFakeTimers();
    standGameInterfaceInTestPage();
    const root = createRoot(document.createElement("div"));
    onTestFinished(() => {
      act(() => root.unmount());
      useDayEndStore.setState(RESTING);
      vi.useRealTimers();
    });
    const onContinue = vi.fn();
    act(() => {
      useDayEndStore.setState({ ...RESTING, phase: "summary", summary: "shown" });
      root.render(<DayEnd summary={{ ...summary, onContinue }} />);
    });
    const pressBegin = () => {
      seeInterfaceFrame();
      act(() => buttonSaying(document.body, words.dayDone.beginDay(13))!.click());
    };
    act(() => void vi.advanceTimersByTime(400));
    pressBegin();
    expect(onContinue).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(100));
    pressBegin();
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("covers the map from the day's end to the new day: Skip in the mist, the summary until Continue, nothing in the black", () => {
    const skip = vi.fn();
    const mist = surfaceOf("veil", summary, skip);
    expect([...mist.querySelectorAll("button")].map(seenText)).toEqual([words.skip]);
    mist.querySelector("button")!.click();
    expect(skip).toHaveBeenCalledOnce();
    expect(surfaceOf("day", summary).querySelector("[data-day-end]")).toBeNull();
    for (const phase of ["nightfall", "black", "dawn"] as const) {
      const dark = surfaceOf(phase, summary);
      expect(dark.querySelector<HTMLElement>("[data-day-end]")!.dataset.dayEnd).toBe(phase);
      expect(dark.querySelectorAll("button")).toHaveLength(0);
    }
  });

  it("drops the page to black at nightfall and lifts it at dawn", () => {
    vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
    standGameInterfaceInTestPage();
    const root = createRoot(document.createElement("div"));
    onTestFinished(() => {
      act(() => root.unmount());
      useDayEndStore.setState(RESTING);
      vi.useRealTimers();
    });
    const enter = (phase: DayEndPhase) =>
      act(() => {
        useDayEndStore.setState({ ...RESTING, phase, summary: "shown" });
        root.render(<DayEnd summary={null} />);
      });
    const darkness = () => seeInterfaceFrame().plates.find(({ fill }) => fill?.join() === NIGHT.join())?.strength ?? 0;
    const after = (seconds: number) => {
      act(() => void vi.advanceTimersByTime(seconds * 1_000));
      return darkness();
    };
    enter("summary");
    expect(darkness()).toBe(0);
    enter("nightfall");
    expect(darkness()).toBe(0);
    const halfway = after(DAY_END_TIMING.nightfall / 2);
    expect(halfway).toBeGreaterThan(0.3);
    expect(halfway).toBeLessThan(1);
    expect(after(DAY_END_TIMING.nightfall / 2)).toBe(1);
    enter("black");
    expect(darkness()).toBe(1);
    enter("dawn");
    expect(darkness()).toBe(1);
    expect(after(DAY_END_TIMING.dawn)).toBe(0);
    enter("day");
    expect(darkness()).toBe(0);
  });
});
