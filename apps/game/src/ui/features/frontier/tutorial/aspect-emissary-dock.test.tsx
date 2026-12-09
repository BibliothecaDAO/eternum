import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aspectName, aspects } from "@bibliothecadao/types";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { HudSheet } from "@/ui/design-system/kit/hud-elements";
import { OPENING, OPENING_MOMENTS, teacherAspectOf, type OpeningMoment } from "../opening/opening";
import { OPENING_RULES } from "../opening/opening-fixtures";
import { ASPECT_EMISSARY_PORTRAITS } from "./aspect-emissaries";
import { AspectEmissaryDock } from "./aspect-emissary-dock";
import { words } from "@/ui/design-system/kit/words";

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

const closeOf = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.getAttribute("aria-label") === words.close,
  ) ?? null;

describe("AspectEmissaryDock", () => {
  it("gives every Aspect its own shipped emissary portrait across all facet delivery sizes", () => {
    const seen = new Set<string>();
    for (const aspect of aspects) {
      const portrait = ASPECT_EMISSARY_PORTRAITS[aspect.id];
      expect(portrait).toBe(`emissary-${aspect.name.toLowerCase()}`);
      expect(seen.has(portrait)).toBe(false);
      seen.add(portrait);
      for (const pixels of [64, 128, 256] as const) {
        const url = iconUrl(portrait, pixels);
        expect(url).toBe(`/icons/facets/${pixels}/${portrait}.webp`);
        expect(existsSync(resolve("public", url.slice(1)))).toBe(true);
      }
    }
    expect(seen.size).toBe(aspects.length);
  });

  it("renders a compact desktop dock with the emissary portrait, Aspect medallion, inline action text, and zero context block", () => {
    const onDismiss = vi.fn();
    const onSkipAll = vi.fn();

    act(() =>
      root.render(
        <AspectEmissaryDock moment="barracks" rules={OPENING_RULES} onDismiss={onDismiss} onSkipAll={onSkipAll} />,
      ),
    );

    const dock = host.querySelector<HTMLElement>("[data-tutorial-dock='barracks']");
    expect(dock).not.toBeNull();
    expect(dock?.dataset.tutorialAspect).toBe("2");
    expect(dock?.dataset.tutorialLayout).toBe("desktop");
    expect(dock?.textContent).toContain("Luminary");
    expect(dock?.textContent).toContain(words.opening.lines.barracks(OPENING_RULES));
    expect(dock?.textContent).toContain(words.opening.actions.barracks);
    expect(host.querySelector(".emissary-dock__context")).toBeNull();
    expect(host.querySelector(".emissary-dock__well")).toBeNull();
    const portrait = host.querySelector<HTMLImageElement>('img[data-icon="emissary-luminary"]');
    expect(portrait?.getAttribute("src")).toBe("/icons/facets/256/emissary-luminary.webp");
    expect(host.querySelector('[data-aspect-mark="2"]')).not.toBeNull();

    act(() => closeOf(host)!.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const pressSkip = () =>
      act(() =>
        [...host.querySelectorAll("button")]
          .find((button) => button.textContent === words.opening.skipTutorial)!
          .click(),
      );
    pressSkip();
    expect(onSkipAll).not.toHaveBeenCalled();
    expect(dock?.textContent).toContain(words.opening.skipFinal);
    expect(closeOf(host)).toBeNull();
    expect(host.querySelector(".emissary-dock__action")).toBeNull();

    act(() =>
      [...host.querySelectorAll("button")].find((button) => button.textContent === words.opening.keepTutorial)!.click(),
    );
    expect(dock?.textContent).not.toContain(words.opening.skipFinal);
    expect(onSkipAll).not.toHaveBeenCalled();

    pressSkip();
    pressSkip();
    expect(onSkipAll).toHaveBeenCalledTimes(1);
  });

  it("assigns every tutorial lesson an unmistakable catalog Aspect speaker with portrait, medallion, name, and color", () => {
    const validIds = new Set(aspects.map((aspect) => aspect.id));
    for (const moment of OPENING_MOMENTS) {
      const aspectId = teacherAspectOf(moment, OPENING_RULES.ownAspect);
      expect(aspectId, `${moment} must resolve to a catalog Aspect`).not.toBeNull();
      expect(validIds.has(aspectId!), `${moment} speaker must be in the Aspect catalog`).toBe(true);
      act(() => root.render(<AspectEmissaryDock moment={moment} rules={OPENING_RULES} onDismiss={vi.fn()} />));
      const dock = host.querySelector<HTMLElement>(`[data-tutorial-dock="${moment}"]`);
      expect(dock, `${moment} must render the dock`).not.toBeNull();
      expect(dock?.dataset.tutorialAspect).toBe(String(aspectId));
      expect(dock?.style.getPropertyValue("--hud-aspect").trim().length).toBeGreaterThan(0);
      expect(dock?.getAttribute("aria-label")?.startsWith(`${aspectName(aspectId!)}: `)).toBe(true);
      expect(host.querySelector(`img[data-icon="${ASPECT_EMISSARY_PORTRAITS[aspectId!]}"]`)).not.toBeNull();
      expect(host.querySelector(`[data-aspect-mark="${aspectId}"]`)).not.toBeNull();
    }
  });

  it("renders each Aspect's distinct emissary portrait and emblem across all four Aspects", () => {
    for (const aspect of aspects) {
      act(() =>
        root.render(
          <AspectEmissaryDock moment="deep" rules={{ ...OPENING_RULES, ownAspect: aspect.id }} onDismiss={vi.fn()} />,
        ),
      );
      const dock = host.querySelector<HTMLElement>("[data-tutorial-dock='deep']");
      const portrait = ASPECT_EMISSARY_PORTRAITS[aspect.id];
      expect(dock?.dataset.tutorialAspect).toBe(String(aspect.id));
      expect(dock?.textContent).toContain(aspectName(aspect.id));
      expect(host.querySelector(`img[data-icon="${portrait}"]`)?.getAttribute("src")).toBe(
        `/icons/facets/256/${portrait}.webp`,
      );
      expect(host.querySelector(`[data-aspect-mark="${aspect.id}"]`)).not.toBeNull();
    }
  });

  it("renders the compact phone layout with the action line, full title, portrait, and Skip tutorial", () => {
    const onSkipAll = vi.fn();
    act(() =>
      root.render(
        <AspectEmissaryDock
          moment="explore"
          rules={OPENING_RULES}
          layout="phone"
          onDismiss={vi.fn()}
          onSkipAll={onSkipAll}
        />,
      ),
    );

    const dock = host.querySelector<HTMLElement>("[data-tutorial-dock='explore']");
    expect(dock?.dataset.layout).toBe("phone");
    expect(dock?.getAttribute("aria-label")).toContain("Insight");
    expect(dock?.textContent).toContain(words.opening.titles.explore());
    expect(dock?.textContent).toContain(words.opening.lines.explore(OPENING_RULES));
    expect(host.querySelector('img[data-icon="emissary-insight"]')?.getAttribute("src")).toBe(
      "/icons/facets/128/emissary-insight.webp",
    );
    expect(host.querySelector(".emissary-dock__action")?.textContent).toContain(words.opening.actions.explore);
    const pressSkip = () =>
      act(() =>
        [...host.querySelectorAll("button")]
          .find((button) => button.textContent === words.opening.skipTutorial)!
          .click(),
      );
    pressSkip();
    expect(dock?.textContent).toContain(words.opening.skipFinal);
    pressSkip();
    expect(onSkipAll).toHaveBeenCalledTimes(1);
  });

  it("renders nothing for own-Aspect lessons while ownAspect is unknown", () => {
    act(() =>
      root.render(
        <AspectEmissaryDock moment="deep" rules={{ ...OPENING_RULES, ownAspect: undefined }} onDismiss={vi.fn()} />,
      ),
    );
    expect(host.querySelector("[data-tutorial-dock]")).toBeNull();
  });

  it("renders the confirmed completion state with a tick, confirmation copy, and no skip or action cue", () => {
    const onDismiss = vi.fn();
    act(() =>
      root.render(
        <AspectEmissaryDock
          moment="explore"
          rules={OPENING_RULES}
          status="completed"
          onDismiss={onDismiss}
          onSkipAll={vi.fn()}
        />,
      ),
    );

    const dock = host.querySelector<HTMLElement>("[data-tutorial-dock='explore']");
    expect(dock).not.toBeNull();
    expect(dock?.dataset.tutorialStatus).toBe("completed");
    expect(dock?.dataset.questTone).toBe("done");
    expect(host.querySelector("[data-quest-check]")?.getAttribute("aria-label")).toBe(words.opening.completedLabel);
    expect(dock?.textContent).toContain(words.opening.completed.explore.line);
    expect(host.querySelector(".emissary-dock__action")).toBeNull();
    expect(
      [...host.querySelectorAll("button")].find((button) => button.textContent === words.opening.skipTutorial),
    ).toBeUndefined();

    act(() => closeOf(host)!.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps a confirmed line while a panel hides it, and retires it 6 s after it is on screen", () => {
    vi.useFakeTimers();
    const observers: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const onDismiss = vi.fn();
      act(() =>
        root.render(
          <AspectEmissaryDock moment="aspects" rules={OPENING_RULES} status="completed" onDismiss={onDismiss} />,
        ),
      );
      act(() => observers.at(-1)!([{ isIntersecting: false }]));
      act(() => vi.advanceTimersByTime(60_000));
      expect(onDismiss).not.toHaveBeenCalled();

      act(() => observers.at(-1)!([{ isIntersecting: true }]));
      act(() => vi.advanceTimersByTime(5_999));
      expect(onDismiss).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("draws a phone's done lesson with a tick, its confirmation title and line, and OK to go on", () => {
    const onDismiss = vi.fn();
    act(() =>
      root.render(
        <AspectEmissaryDock
          moment="barracks"
          rules={OPENING_RULES}
          layout="phone"
          status="completed"
          onDismiss={onDismiss}
        />,
      ),
    );
    const dock = host.querySelector<HTMLElement>("[data-tutorial-dock='barracks']")!;
    expect(dock.dataset.questTone).toBe("done");
    expect(dock.textContent).toContain(words.opening.completed.barracks.title);
    expect(dock.querySelector("[data-quest-objective]")?.textContent).toBe(words.opening.completed.barracks.line);
    expect(dock.querySelector("[data-quest-check]")?.getAttribute("aria-label")).toBe(words.opening.completedLabel);
    expect(dock.querySelector(".emissary-dock__action")).toBeNull();
    act(() => closeOf(dock)!.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("titles the day-end lesson with the time the day has left", () => {
    act(() =>
      root.render(
        <AspectEmissaryDock
          moment="day-end"
          rules={{ ...OPENING_RULES, dayLeftSeconds: 30 * 60 }}
          layout="phone"
          onDismiss={vi.fn()}
        />,
      ),
    );
    expect(host.querySelector("[data-tutorial-dock]")?.textContent).toContain("Day ends in 30m");
  });

  it("never retires a lesson that is still showing", () => {
    vi.useFakeTimers();
    try {
      const onDismiss = vi.fn();
      act(() => root.render(<AspectEmissaryDock moment="barracks" rules={OPENING_RULES} onDismiss={onDismiss} />));
      act(() => vi.advanceTimersByTime(60_000));
      expect(onDismiss).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  const renderOverSheet = (
    moment: OpeningMoment,
    sheet: string | null,
    layout: "phone" | "desktop" = "phone",
    status: "showing" | "completed" = "showing",
  ) => {
    const onDismiss = vi.fn();
    const onSkipAll = vi.fn();
    act(() =>
      root.render(
        <>
          <AspectEmissaryDock
            moment={moment}
            rules={OPENING_RULES}
            layout={layout}
            status={status}
            onDismiss={onDismiss}
            onSkipAll={onSkipAll}
          />
          {sheet && (
            <HudSheet label={sheet} onClose={vi.fn()}>
              <p>sheet</p>
            </HudSheet>
          )}
        </>,
      ),
    );
    return { dock: () => host.querySelector<HTMLElement>("[data-tutorial-dock]")!, onDismiss, onSkipAll };
  };
  const press = (name: string) =>
    act(() =>
      [...host.querySelectorAll<HTMLButtonElement>("[data-tutorial-dock] button")]
        .find((button) => button.textContent === name || button.getAttribute("aria-label") === name)!
        .click(),
    );

  it("folds to the guidance strip over the sheet its lesson asks for, keeping Skip's two steps", () => {
    const { dock, onSkipAll } = renderOverSheet("barracks", words.build);
    expect(dock().dataset.tutorialForm).toBe("strip");
    expect(dock().textContent).toContain(words.opening.titles.barracks());
    expect(dock().textContent).toContain(words.opening.inSheet.barracks(OPENING_RULES));
    expect(closeOf(dock())).toBeNull();

    press(words.opening.skipTutorial);
    expect(dock().textContent).toContain(words.opening.skipFinal);
    expect(onSkipAll).not.toHaveBeenCalled();
    press(words.opening.skipTutorial);
    expect(onSkipAll).toHaveBeenCalledTimes(1);
  });

  it("folds to the one-line reminder over any other sheet, which expands to the card and closes the lesson", () => {
    const { dock, onDismiss } = renderOverSheet("barracks", words.settingsWord);
    expect(dock().dataset.tutorialForm).toBe("reminder");
    expect(dock().textContent).toContain(words.opening.tutorial);
    expect(dock().textContent).toContain(words.opening.titles.barracks());

    press(words.opening.showLesson);
    expect(dock().dataset.tutorialForm).toBe("card");
    expect(dock().textContent).toContain(words.opening.lines.barracks(OPENING_RULES));

    renderOverSheet("barracks", null);
    expect(dock().dataset.tutorialForm).toBe("card");
    renderOverSheet("barracks", words.settingsWord);
    expect(dock().dataset.tutorialForm).toBe("reminder");
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("folds again when one sheet replaces another in the same moment", () => {
    const { dock } = renderOverSheet("barracks", words.settingsWord);
    press(words.opening.showLesson);
    expect(dock().dataset.tutorialForm).toBe("card");
    renderOverSheet("barracks", words.menu);
    expect(dock().dataset.tutorialForm).toBe("reminder");
  });

  it("gives the done Barracks lesson OK over the Build sheet and on its card once the sheet closes, and retires that card once seen", () => {
    vi.useFakeTimers();
    const watched: Array<{ element: Element; seen: (entries: Array<{ isIntersecting: boolean }>) => void }> = [];
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        readonly seen: (entries: Array<{ isIntersecting: boolean }>) => void;
        constructor(seen: (entries: Array<{ isIntersecting: boolean }>) => void) {
          this.seen = seen;
        }
        observe(element: Element) {
          watched.push({ element, seen: this.seen });
        }
        disconnect() {}
      },
    );
    try {
      const overSheet = renderOverSheet("barracks", words.build, "phone", "completed");
      expect(overSheet.dock().dataset.tutorialForm).toBe("strip");
      press(words.close);
      expect(overSheet.onDismiss).toHaveBeenCalledTimes(1);

      const { dock, onDismiss } = renderOverSheet("barracks", null, "phone", "completed");
      expect(dock().dataset.tutorialForm).toBe("card");
      expect(closeOf(dock())).not.toBeNull();
      act(() => watched.find(({ element }) => element === dock())!.seen([{ isIntersecting: true }]));
      act(() => vi.advanceTimersByTime(6_000));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  const COMPLETING_MOMENTS = OPENING_MOMENTS.filter(
    (moment) => "completesWhen" in OPENING[moment] || "completesWhileShowing" in OPENING[moment],
  );
  const sheetsOver = (moment: OpeningMoment) => {
    const spec = OPENING[moment];
    return [null, words.settingsWord, ...("asks" in spec ? [spec.asks.sheet] : [])];
  };

  it.each(COMPLETING_MOMENTS)(
    "gives the done %s lesson its title and an OK that closes it, on a phone and a desktop, over every sheet",
    (moment) => {
      expect(moment in words.opening.completed).toBe(true);
      const done = words.opening.completed[moment as keyof typeof words.opening.completed];
      for (const layout of ["phone", "desktop"] as const) {
        for (const sheet of sheetsOver(moment)) {
          const { dock, onDismiss } = renderOverSheet(moment, sheet, layout, "completed");
          const where = `${layout} over ${sheet ?? "no sheet"}`;
          expect(dock().dataset.tutorialForm, where).not.toBe("reminder");
          expect(dock().textContent, where).toContain(done.title);
          act(() => closeOf(dock())!.click());
          expect(onDismiss, where).toHaveBeenCalledTimes(1);
        }
      }
    },
  );

  it("closes the lesson from the reminder's OK", () => {
    const { onDismiss } = renderOverSheet("deploy", words.settingsWord);
    press(words.close);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps the full card on a desktop, where sheets stand in the rail", () => {
    const { dock } = renderOverSheet("barracks", words.settingsWord, "desktop");
    expect(dock().dataset.tutorialForm).toBe("card");
  });
});
