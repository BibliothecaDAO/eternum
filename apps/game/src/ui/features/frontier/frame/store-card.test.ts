import { drawPart, spokenName } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, expect, it, vi } from "vitest";

import type { BaneCut } from "./bane-cut";
import { storeCard, type StoreLine } from "./store-card";

const look = hudLook("frontier", false);
const CARD_WIDTH = 320;
const CALM: StoreLine = {
  kind: "wheat",
  perHour: 500,
  held: 9_640,
  limit: 18_000,
  tone: "calm",
  fullIn: 16 * 3_600 + 44 * 60,
  noBuilding: false,
};

let clear: (() => void) | undefined;
afterEach(() => {
  clear?.();
  clear = undefined;
});

const draw = (line: Partial<StoreLine>, cut?: BaneCut) => {
  clear?.();
  const spend = vi.fn();
  const build = vi.fn();
  const drawn = drawPart(look, storeCard(look, { line: { ...CALM, ...line }, spend, build, cut }, CARD_WIDTH));
  clear = drawn.clear;
  const { surface } = drawn;
  return {
    surface,
    spend,
    build,
    said: () => surface.querySelector("[data-store-card]")!.textContent,
    press: (name: string) => [...surface.querySelectorAll("button")].find((each) => spokenName(each) === name)!.click(),
  };
};

it("says a store's rate, what it holds of its limit and when it is full", () => {
  const card = draw({});
  expect(card.surface.querySelectorAll('[data-store-card="wheat"]')).toHaveLength(1);
  for (const said of [`${words.fullIn} 16h 44m`, "+8.3/min", "9,640 / 18K"]) expect(card.said()).toContain(said);
});

it("shows the research level after the rate, and nothing before the first", () => {
  expect(draw({ level: 6 }).said()).toContain(words.researchTree.level(6));
  expect(draw({ level: 0 }).said()).not.toContain(words.researchTree.level(0));
});

it("sends a full store to where it is spent, making nothing meanwhile", () => {
  const card = draw({ kind: "labor", held: 18_000, tone: "ember" });
  expect(card.said()).toContain("0/min");
  expect(card.said()).toContain(words.full);
  card.press(words.realm);
  expect(card.spend).toHaveBeenCalledWith("realm");
});

it("offers Build for a store no building makes", () => {
  const card = draw({ kind: "troops", perHour: 0, noBuilding: true, fullIn: undefined });
  card.press(words.build);
  expect(card.build).toHaveBeenCalledTimes(1);
});

it("adds how full an amber store is, and never rounds a filling one to 100%", () => {
  expect(draw({ held: 14_400, tone: "amber", fullIn: 900 }).said()).toContain(`${words.fullIn} 15m · 80%`);
  expect(draw({ held: 17_950, tone: "amber", fullIn: 300 }).said()).toContain(`${words.fullIn} 5m · 99%`);
});

it("marks the rate and every maker on a bane day that cuts production", () => {
  const cut: BaneCut = { figure: "production", mark: "▾", line: "Production 50%", icon: "bane-world" };
  const { surface } = draw({ makers: ["2 Farms +5/min"] }, cut);
  expect(
    [...surface.querySelectorAll('[data-bane-figure="production"]')].map((figure) => figure.getAttribute("aria-label")),
  ).toEqual([`+8.3/min, ${cut.line}`, `2 Farms +5/min, ${cut.line}`]);
  expect(surface.querySelector('[data-bane-line="production"]')?.textContent).toBe(cut.line);
});
