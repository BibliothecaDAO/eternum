import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BANNED_WORDS, VOICE_RULES } from "@bibliothecadao/types";
import { drawFramePlaceInTestPage } from "@/testing/game-interface";
import { OpeningNotice } from "./opening-notice";
import { OpeningProvider, usePartShown } from "./opening-context";
import { OPENING, OPENING_MOMENTS, partShown, type OpeningMoment } from "./opening";
import { OPENING_RULES } from "./opening-fixtures";
import { type LessonScreen, lineOn, saidWith } from "../tutorial/lesson-line";
import { words as wordTable } from "@/ui/design-system/kit/words";

const LESSON_SCREENS = ["desktop", "phone"] as const satisfies readonly LessonScreen[];

let host: HTMLDivElement;
let root: Root;
let lesson: ReturnType<typeof drawFramePlaceInTestPage>;
beforeEach(() => {
  lesson = drawFramePlaceInTestPage("lesson", { phone: false });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  lesson.close();
  host.remove();
});

const renderMoment = (moment: OpeningMoment) => {
  act(() =>
    root.render(
      <OpeningNotice
        lesson={{ moment, rules: OPENING_RULES, status: "showing", phone: false, onMap: true, dismiss: () => {} }}
      />,
    ),
  );
  act(() =>
    lesson.surface.querySelector<HTMLButtonElement>(`button[aria-label="${wordTable.opening.showLesson}"]`)!.click(),
  );
  return lesson.surface.textContent ?? "";
};

describe("the interface that opens as you play", () => {
  it("shows no waiting part initially, and a part once its moment is reached", () => {
    const empty = new Set<OpeningMoment>();
    expect(partShown(empty, "building-list")).toBe(false);
    const barracks = new Set<OpeningMoment>(["barracks"]);
    expect(partShown(barracks, "building-list")).toBe(true);
    expect(partShown(barracks, "essence-store")).toBe(false);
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
    const ruleVariants = [
      OPENING_RULES,
      { ...OPENING_RULES, dayLeftSeconds: undefined },
      { ...OPENING_RULES, firstFight: { ...OPENING_RULES.firstFight!, attacks: 1 } },
      { ...OPENING_RULES, firstFight: { ...OPENING_RULES.firstFight!, attacks: null } },
      { ...OPENING_RULES, firstFight: { ...OPENING_RULES.firstFight!, isArmyPicked: true } },
      { ...OPENING_RULES, veil: { boss: { attacks: null, needs: "castle" as const } } },
      { ...OPENING_RULES, veil: { boss: { attacks: null, needs: "army" as const } } },
    ];
    const completableMoments = OPENING_MOMENTS.filter(
      (moment) => "completesWhen" in OPENING[moment] || "completesWhileShowing" in OPENING[moment],
    );
    expect(Object.keys(wordTable.opening.completed).sort()).toEqual([...completableMoments].sort());
    for (const moment of OPENING_MOMENTS) {
      const texts = ruleVariants.flatMap((variant) => [
        wordTable.opening.lines[moment](variant),
        wordTable.opening.titles[moment](variant),
      ]);
      if (moment in wordTable.opening.overview) {
        const { title, line } = wordTable.opening.overview[moment as keyof typeof wordTable.opening.overview];
        texts.push(title, line);
      }
      if (moment in wordTable.opening.completed) {
        const { title, line } = wordTable.opening.completed[moment as keyof typeof wordTable.opening.completed];
        const told = typeof line === "function" ? line(OPENING_RULES) : line;
        texts.push(title, ...LESSON_SCREENS.map((screen) => saidWith(lineOn(told, screen), OPENING_RULES.day)));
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
      "attack",
      "oath",
      "shop",
      "relic",
      "city",
      "spire",
      "day-end",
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
});
