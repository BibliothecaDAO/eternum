import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BANNED_WORDS, VOICE_RULES } from "@bibliothecadao/types";
import { AspectEmissaryDock } from "../tutorial/aspect-emissary-dock";
import { OpeningProvider, usePartShown } from "./opening-context";
import { OPENING, OPENING_MOMENTS, partShown, type OpeningMoment } from "./opening";
import { OPENING_RULES } from "./opening-fixtures";
import { words as wordTable } from "@/ui/design-system/kit/words";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const renderMoment = (moment: OpeningMoment, onDismiss = () => {}, onSkipAll?: () => void) => {
  act(() =>
    root.render(
      <AspectEmissaryDock moment={moment} rules={OPENING_RULES} onDismiss={onDismiss} onSkipAll={onSkipAll} />,
    ),
  );
  return host.textContent ?? "";
};

describe("the interface that opens as you play", () => {
  it("shows no waiting part initially, and a part once its moment is reached", () => {
    const empty = new Set<OpeningMoment>();
    expect(partShown(empty, "building-list")).toBe(false);
    expect(partShown(empty, "bane-row")).toBe(false);
    const barracks = new Set<OpeningMoment>(["barracks"]);
    expect(partShown(barracks, "building-list")).toBe(true);
    expect(partShown(barracks, "essence-store")).toBe(false);
    expect(partShown(new Set<OpeningMoment>(["bane"]), "bane-row")).toBe(true);
  });

  it("keeps a part earned on an earlier day: only the moment counts, not what is held now", () => {
    expect(partShown(new Set<OpeningMoment>(["essence"]), "essence-store")).toBe(true);
  });

  it("shows every part once all is open: the tutorial skipped, outside the game's HUD or while watching", () => {
    for (const moment of OPENING_MOMENTS)
      for (const part of OPENING[moment].parts) expect(partShown("all", part)).toBe(true);
  });

  it("waits each part on exactly one moment", () => {
    const parts = OPENING_MOMENTS.flatMap((moment) => OPENING[moment].parts);
    expect(new Set(parts).size).toBe(parts.length);
  });

  it("keeps every contextual line within the word budget and free of banned or numeric depth jargon", () => {
    const ruleVariants = [OPENING_RULES, { ...OPENING_RULES, dayLeftSeconds: undefined }];
    const completableMoments = OPENING_MOMENTS.filter(
      (moment) => "completesWhen" in OPENING[moment] || "completesWhileShowing" in OPENING[moment],
    );
    expect(Object.keys(wordTable.opening.completed).sort()).toEqual([...completableMoments].sort());
    for (const moment of OPENING_MOMENTS) {
      const texts = ruleVariants.flatMap((variant) => [
        wordTable.opening.lines[moment](variant),
        wordTable.opening.titles[moment](variant),
      ]);
      if (moment in wordTable.opening.completed) {
        const { title, line } = wordTable.opening.completed[moment as keyof typeof wordTable.opening.completed];
        texts.push(title, line);
      }
      for (const text of texts) {
        const words = text.trim().split(/\s+/).filter(Boolean);
        expect(words.length, `${moment}: "${text}"`).toBeLessThanOrEqual(14);
        for (const entry of BANNED_WORDS) {
          expect(text, `${moment} used banned phrase ${entry.banned}`).not.toMatch(entry.pattern);
        }
        for (const rule of VOICE_RULES) {
          if (rule.forbidden) expect(text, `${moment} broke voice rule ${rule.rule}`).not.toMatch(rule.forbidden);
        }
      }
    }
  });

  it("renders each moment with live rule figures and its desktop action", () => {
    const moments = [
      "barracks",
      "deploy",
      "explore",
      "oath",
      "shop",
      "relic",
      "city",
      "spire",
      "deep",
      "day-end",
      "bane",
      "aspects",
      "daily-quest",
      "essence",
    ] as const;
    for (const moment of moments)
      expect(renderMoment(moment)).toContain(wordTable.opening.lines[moment](OPENING_RULES));
  });

  it("draws a gated part once its moment is reached, and every part outside the HUD's provider", () => {
    const Research = () => (usePartShown("research") ? <i data-part /> : null);
    const draw = (opened?: Set<OpeningMoment>) =>
      act(() =>
        root.render(
          opened ? (
            <OpeningProvider opened={opened}>
              <Research />
            </OpeningProvider>
          ) : (
            <Research />
          ),
        ),
      );
    draw(new Set(["barracks"]));
    expect(host.querySelector("[data-part]")).toBeNull();
    draw(new Set(["barracks", "essence"]));
    expect(host.querySelector("[data-part]")).not.toBeNull();
    draw();
    expect(host.querySelector("[data-part]")).not.toBeNull();
  });

  it("dismisses a line with OK and skips all with Skip tutorial", () => {
    const onDismiss = vi.fn();
    const onSkipAll = vi.fn();
    renderMoment("essence", onDismiss, onSkipAll);
    act(() =>
      [...host.querySelectorAll("button")].find((each) => each.getAttribute("aria-label") === wordTable.close)!.click(),
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
    const pressSkip = () =>
      act(() =>
        [...host.querySelectorAll("button")]
          .find((each) => each.textContent === wordTable.opening.skipTutorial)!
          .click(),
      );
    pressSkip();
    expect(onSkipAll).not.toHaveBeenCalled();
    pressSkip();
    expect(onSkipAll).toHaveBeenCalledTimes(1);
  });
});
