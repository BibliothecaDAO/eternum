import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { campFightScenario } from "@/lab/game/camp-fight-scenario";
import { type ActionPath, ActionPaths, ActionType, configManager } from "@bibliothecadao/eternum";
import { aspectName, aspects, structureName, StructureType } from "@bibliothecadao/types";
import { nonEmpty } from "@/testing/non-empty";
import { drawFramePlaceInTestPage, picturesInFramePlace } from "@/testing/game-interface";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { HudSheet } from "@/ui/design-system/kit/hud-elements";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";
import { OPENING, OPENING_MOMENTS, screenOf, teacherAspectOf, type OpeningMoment } from "../opening/opening";
import { OPENING_RULES } from "../opening/opening-fixtures";
import { OpeningNotice } from "../opening/opening-notice";
import { lessonPictures } from "./emissary-screen";
import { ASPECT_EMISSARY_PORTRAITS } from "./aspect-emissaries";
import { lineOn, saidWith } from "./lesson-line";
import type { LessonShown } from "./use-emissary-lesson";

let page: HTMLDivElement;
let root: Root;
let drawn: ReturnType<typeof drawFramePlaceInTestPage> | undefined;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  drawn?.close();
  drawn = undefined;
  page.remove();
});

const CardSaying = ({ says }: { says: string }) => {
  useMarkFrameOpen("Stormfall", says);
  return null;
};

const teach = (
  { phone = false, ...shown }: Partial<LessonShown> & Pick<LessonShown, "moment">,
  sheet: string | null = null,
  cardSays: string | null = null,
) => {
  const dismiss = vi.fn();
  const skipAll = vi.fn();
  const lesson: LessonShown = {
    rules: OPENING_RULES,
    status: "showing",
    phone,
    onMap: screenOf(shown.moment) !== "realm",
    dismiss,
    skipAll,
    ...shown,
  };
  drawn?.close();
  drawn = drawFramePlaceInTestPage("lesson", { phone });
  act(() =>
    root.render(
      <>
        <OpeningNotice lesson={lesson} />
        {cardSays !== null && <CardSaying says={cardSays} />}
        {sheet && (
          <HudSheet label={sheet} onClose={vi.fn()}>
            <p>sheet</p>
          </HudSheet>
        )}
      </>,
    ),
  );
  return { dismiss, skipAll };
};
const lineSaid = (line: Parameters<typeof lineOn>[0], phone: boolean) =>
  saidWith(lineOn(line, phone ? "phone" : "desktop"), OPENING_RULES.day);
const dock = () => drawn!.surface.querySelector<HTMLElement>("[data-tutorial-dock]");
const button = (name: string) =>
  [...drawn!.surface.querySelectorAll("button")].find(
    (each) => each.textContent === name || each.getAttribute("aria-label") === name,
  );
const press = (name: string) => act(() => button(name)!.click());
const asksWhatToDo = () => drawn!.surface.querySelector("[data-tutorial-action]")?.textContent;

describe("the tutorial's lesson", () => {
  it.each([true, false])("separates the race briefing from the first instruction (phone %s)", (phone) => {
    const finishHeight = 45678;
    const start = vi.fn();
    const { dismiss, skipAll } = teach({ moment: "barracks", phone, start, rules: { ...OPENING_RULES, finishHeight } });
    const content = () => dock()!.textContent;
    expect(content()).toContain(words.seasonBoard.firstTo(finishHeight));
    expect(content()).toContain(words.seasonBoard.raise);
    for (const topic of nonEmpty(Object.values(words.opening.overview))) expect(content()).toContain(topic.line);
    expect(asksWhatToDo()).toBeUndefined();
    expect(dock()!.querySelectorAll("button")).toHaveLength(1);
    expect(dock()!.querySelector('[role="meter"]')).toBeNull();
    press(words.opening.start);
    expect(start).toHaveBeenCalledOnce();
    teach({ moment: "barracks", phone });
    expect(asksWhatToDo()).toBe(words.opening.actions.barracks);
    press(words.opening.showLesson);
    expect(dock()!.querySelector("[data-opening-overview]")).toBeNull();
    expect(content()).toContain(words.opening.lines.barracks(OPENING_RULES));
    expect(dismiss).not.toHaveBeenCalled();
    expect(skipAll).not.toHaveBeenCalled();
  });

  it("follows the first win on the four real lessons, leaving later advice unnumbered", () => {
    const order = ["barracks", "deploy", "explore", "attack"] as const;
    for (const [index, moment] of nonEmpty(order.entries())) {
      teach({ moment, phone: true });
      const track = dock()!.querySelector('[role="meter"]');
      expect(track?.getAttribute("aria-label")).toBe(words.opening.step(index + 1, order.length));
      expect(track?.getAttribute("aria-valuenow")).toBe(String(index));
      expect(track?.getAttribute("aria-valuemax")).toBe(String(order.length));
      expect(dock()!.querySelector("[data-opening-overview]")).toBeNull();
    }
    teach({ moment: "attack", status: "completed" });
    expect(dock()!.textContent).toContain(words.opening.completed.attack.title);
    expect(dock()!.querySelector('[role="meter"]')?.getAttribute("aria-valuenow")).toBe(String(order.length));
    teach({ moment: "daily-quest" });
    expect(dock()!.querySelector('[role="meter"]')).toBeNull();
  });

  it.each([true, false])("takes the player to the right view without dismissing or ordering (phone %s)", (phone) => {
    const goRealm = vi.fn();
    const goSurface = vi.fn();
    const pickArmy = vi.fn();
    const controls = { phone, goRealm, goSurface, pickArmy };
    const { dismiss } = teach({ ...controls, moment: "barracks", onMap: true });
    press(words.opening.doors.realm());
    expect(goRealm).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
    teach({ ...controls, moment: "deploy", onMap: false });
    press(words.opening.doors.surface());
    expect(goSurface).toHaveBeenCalledOnce();
    teach({ ...controls, moment: "deploy", onMap: true });
    expect(button(words.opening.doors.surface())).toBeUndefined();
    expect(pickArmy).not.toHaveBeenCalled();
  });

  it.each([true, false])("changes from picking the army to exploring once selected (phone %s)", (phone) => {
    const pickArmy = vi.fn();
    const explorer = { army: 201, picked: false };
    const rules = { ...OPENING_RULES, explorer };
    teach({ moment: "explore", phone, rules, pickArmy });
    press(words.opening.pickArmy);
    expect(pickArmy.mock.calls).toEqual([[explorer.army]]);
    teach({ moment: "explore", phone, rules: { ...rules, explorer: { ...explorer, picked: true } }, pickArmy });
    expect(button(words.opening.pickArmy)).toBeUndefined();
    expect(asksWhatToDo()).toBe(lineSaid(words.opening.explorePicked, phone));
    teach({ moment: "explore", phone, rules, pickArmy }, words.settingsWord);
    expect(button(words.opening.pickArmy)).toBeUndefined();
  });

  it("gives every Aspect its own shipped emissary portrait at each size it is drawn", () => {
    const portraits = aspects.map(({ id }) => ASPECT_EMISSARY_PORTRAITS[id]);
    expect(new Set(portraits).size).toBe(aspects.length);
    for (const { id } of nonEmpty(aspects)) {
      const portrait = iconUrl(ASPECT_EMISSARY_PORTRAITS[id], 256);
      expect(lessonPictures(id)).toEqual([portrait]);
      expect(existsSync(resolve("public", portrait.slice(1)))).toBe(true);
    }
  });

  it.each([true, false])("says its title and what to press, and why once its arrow opens it (phone %s)", (phone) => {
    teach({ moment: "barracks", phone });
    expect(dock()!.dataset.tutorialForm).toBe("reminder");
    expect(dock()!.textContent).toContain(words.opening.titles.barracks());
    expect(asksWhatToDo()).toBe(words.opening.actions.barracks);
    expect(dock()!.textContent).not.toContain(words.opening.lines.barracks(OPENING_RULES));
    press(words.opening.showLesson);
    expect(dock()!.textContent).toContain(words.opening.lines.barracks(OPENING_RULES));
    teach({ moment: "day-end", phone });
    expect(dock()!.dataset.tutorialForm).toBe("reminder");
  });

  it.each([true, false])(
    "keeps one sentence in sight: on the lesson, or on the open card alone (phone %s)",
    (phone) => {
      const sentence = words.opening.sights.attack(OPENING_RULES);
      const inSight = () => drawn!.surface.querySelector("[data-tutorial-sight]")?.textContent;
      teach({ moment: "attack", phone });
      expect(inSight()).toBe(sentence);
      expect(asksWhatToDo()).toBeUndefined();
      teach({ moment: "attack", phone }, null, sentence);
      expect(dock()!.textContent).toContain(words.opening.titles.attack());
      expect(dock()!.textContent).not.toContain(sentence);
      teach({ moment: "attack", phone });
      press(words.opening.showLesson);
      expect(dock()!.textContent!.split(sentence)).toHaveLength(2);
      expect(asksWhatToDo()).toBe(words.opening.actions.attack[phone ? "phone" : "desktop"]);
    },
  );

  it("folds to its title on a phone while an order is open, and tells its step again once it is gone", () => {
    configManager.setActiveGame(1);
    configManager.setStore(campFightScenario().store);
    const tile = { col: 3, row: 4 };
    const step = (row: number, actionType?: ActionType) => ({ hex: { col: tile.col, row }, actionType });
    const path = [step(3), step(tile.row, ActionType.Explore)] as ActionPath[];
    const { entityActions } = useUIStore.getState();
    const order = (hoveredHex: typeof tile | null) =>
      act(() =>
        useUIStore.setState({
          entityActions: {
            ...entityActions,
            selectedEntityId: 201,
            hoveredHex,
            actionPaths: new Map([[ActionPaths.posKey(tile, true), path]]),
          },
        }),
      );
    teach({ moment: "barracks", phone: true });
    order(tile);
    expect(dock()!.textContent).toBe(words.opening.titles.barracks());
    order(null);
    expect(asksWhatToDo()).toBe(words.opening.actions.barracks);
    act(() => useUIStore.setState({ entityActions }));
  });

  it("keeps its sentence on a computer beside a panel or a card that does not say it", () => {
    const veil = { ...OPENING_RULES, veil: { boss: { attacks: null, needs: "castle" as const } } };
    teach({ moment: "spire", rules: veil, phone: false }, "2,000 Knights", words.fight.holds);
    expect(dock()!.textContent).toContain(words.opening.veilNeeds.castle);
  });

  it("names the Farm by its picture and its one sentence, folded and open", () => {
    const rules = { ...OPENING_RULES, wheat: { level: "low", farm: { kind: "payable" } } } as const;
    teach({ moment: "wheat", rules });
    expect(dock()!.textContent).toContain(words.opening.titles.wheat(rules));
    expect(dock()!.textContent).toContain(words.opening.lines.wheat(rules));
    expect(picturesInFramePlace("lesson", { phone: false })).toContain(iconUrl("farm", 64));
    press(words.opening.showLesson);
    expect(dock()!.textContent!.split(words.opening.lines.wheat(rules))).toHaveLength(2);
    expect(picturesInFramePlace("lesson", { phone: false })).toContain(iconUrl("farm", 256));
    expect(asksWhatToDo()).toBeUndefined();
  });

  it("says folded that the armies go, and its two sentences once open", () => {
    teach({ moment: "day-end" });
    for (const line of nonEmpty(words.opening.folded["day-end"])) expect(dock()!.textContent).toContain(line);
    expect(asksWhatToDo()).toBeUndefined();
    press(words.opening.showLesson);
    expect(dock()!.textContent).toContain(words.opening.lines["day-end"]());
    expect(asksWhatToDo()).toBe(words.opening.actions["day-end"]);
  });

  it("keeps the enemy shortcut repeatable and the explanation available before and after using it", () => {
    const show = vi.fn();
    teach({ moment: "attack", show, phone: true });
    expect(button(words.opening.showLesson)).toBeDefined();
    press(words.opening.showEnemy);
    expect(show).toHaveBeenCalledOnce();
    press(words.opening.showEnemy);
    expect(show).toHaveBeenCalledTimes(2);
    press(words.opening.showLesson);
    expect(asksWhatToDo()).toBe(words.opening.actions.attack.phone);
    press(words.opening.skipTutorial);
    expect(dock()!.textContent).toContain(words.opening.skipFinal);
  });

  it("stays open as the player opened it while the card under it changes its sentence", () => {
    teach({ moment: "attack" }, null, words.opening.winsIn(3));
    press(words.opening.showLesson);
    expect(dock()!.dataset.tutorialForm).toBe("card");
    teach({ moment: "attack" }, null, words.opening.winsIn(2));
    expect(dock()!.dataset.tutorialForm).toBe("card");
  });

  it("asks for no attack while no army can win", () => {
    const rules = { ...OPENING_RULES, firstFight: { ...OPENING_RULES.firstFight!, attacks: null } };
    teach({ moment: "attack", rules });
    expect(dock()!.textContent).toContain(words.opening.sights.attack(rules));
    press(words.opening.showLesson);
    expect(asksWhatToDo()).toBeUndefined();
    const veil = { ...OPENING_RULES, veil: { boss: { attacks: null, needs: "castle" as const } } };
    teach({ moment: "spire", rules: veil });
    expect(dock()!.textContent).toContain(structureName(StructureType.VeilBoss));
    press(words.opening.showLesson);
    expect(dock()!.textContent).toContain(words.opening.sights.spire(veil));
    expect(asksWhatToDo()).toBeUndefined();
  });

  it.each([
    ["barracks", true, words.opening.goTo.realm],
    ["explore", false, words.opening.goTo.map],
    ["attack", false, words.opening.goTo.map],
    ["well-lore", false, words.opening.goTo.map],
    ["shrine-lore", false, words.opening.goTo.map],
  ] as const)(
    "tells the way to the %s lesson's screen while another is shown, and no press of it",
    (moment, onMap, door) => {
      const way = lineSaid(door, false);
      const pressesThere = Object.values(words.opening.nextPress);
      teach({ moment, onMap });
      expect(asksWhatToDo()).toBe(way);
      press(words.opening.showLesson);
      expect(asksWhatToDo()).toBe(way);
      for (const each of nonEmpty(pressesThere)) expect(dock()!.textContent).not.toContain(each);
      teach({ moment, onMap: !onMap });
      expect(dock()!.textContent).not.toContain(way);
    },
  );

  it("names the army selection before teaching the input for a blue mist tile", () => {
    teach({ moment: "explore", phone: true });
    expect(asksWhatToDo()).toBe(words.opening.actions.explore.phone);
    teach({ moment: "explore", phone: false });
    expect(asksWhatToDo()).toBe(words.opening.actions.explore.desktop);
  });

  it("resumes the instruction without reopening the skip confirmation", () => {
    const { skipAll } = teach({ moment: "barracks" });
    press(words.opening.showLesson);
    press(words.opening.skipTutorial);
    press(words.opening.skipTutorial);
    expect(skipAll).toHaveBeenCalledOnce();
    act(() => root.render(<OpeningNotice lesson={null} />));
    teach({ moment: "barracks" });
    expect(asksWhatToDo()).toBe(words.opening.actions.barracks);
    expect(button(words.opening.showLesson)).toBeDefined();
    expect(button(words.opening.keepTutorial)).toBeUndefined();
  });

  it("says who speaks, what to know and what to do, and asks twice before it skips all", () => {
    const { dismiss, skipAll } = teach({ moment: "barracks" });
    press(words.opening.showLesson);
    expect(dock()!.dataset.tutorialAspect).toBe("2");
    expect(dock()!.getAttribute("aria-label")).toBe(`${aspectName(2)}: ${words.opening.titles.barracks()}`);
    expect(dock()!.textContent).toContain(words.opening.lines.barracks(OPENING_RULES));
    expect(asksWhatToDo()).toBe(words.opening.actions.barracks);
    const escape = () =>
      act(() => {
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
    press(words.opening.skipTutorial);
    expect(dock()!.textContent).toContain(words.opening.skipFinal);
    escape();
    expect(asksWhatToDo()).toBe(words.opening.actions.barracks);
    escape();
    expect(button(words.opening.showLesson)).toBeDefined();
    expect(dismiss).not.toHaveBeenCalled();
    press(words.opening.showLesson);

    press(words.opening.skipTutorial);
    expect(skipAll).not.toHaveBeenCalled();
    expect(dock()!.textContent).toContain(words.opening.skipFinal);
    expect(button(words.close)).toBeUndefined();
    expect(asksWhatToDo()).toBeUndefined();

    press(words.opening.keepTutorial);
    expect(dock()!.textContent).not.toContain(words.opening.skipFinal);
    press(words.opening.skipTutorial);
    press(words.opening.skipTutorial);
    expect(skipAll).toHaveBeenCalledTimes(1);
  });

  it.each(OPENING_MOMENTS)("has %s taught by an Aspect, drawn with its picture or the Aspect's portrait", (moment) => {
    const aspect = teacherAspectOf(moment, OPENING_RULES.ownAspect)!;
    teach({ moment });
    press(words.opening.showLesson);
    expect(dock()!.dataset.tutorialAspect).toBe(String(aspect));
    expect(dock()!.getAttribute("aria-label")).toBe(
      `${aspectName(aspect)}: ${words.opening.titles[moment](OPENING_RULES)}`,
    );
    const spec = OPENING[moment];
    const drawn = "picture" in spec ? spec.picture : ASPECT_EMISSARY_PORTRAITS[aspect];
    expect(picturesInFramePlace("lesson", { phone: false })).toContain(courtIcon(drawn, 256));
  });

  it.each(aspects)("has $name teach its own player", ({ id }) => {
    teach({ moment: "day-end", rules: { ...OPENING_RULES, ownAspect: id } });
    expect(dock()!.dataset.tutorialAspect).toBe(String(id));
    expect(picturesInFramePlace("lesson", { phone: false })).toContain(courtIcon("info"));
  });

  it("draws nothing for a player's own Aspect while it is unknown", () => {
    teach({ moment: "day-end", rules: { ...OPENING_RULES, ownAspect: undefined } });
    expect(dock()).toBeNull();
  });

  it("titles the day-end lesson with the time the day has left", () => {
    const rules = { ...OPENING_RULES, dayLeftSeconds: 30 * 60 };
    teach({ moment: "day-end", rules, phone: true });
    expect(dock()!.textContent).toContain(words.opening.titles["day-end"](rules));
  });

  it("retires a confirmed lesson after 3 s, and never one still showing", () => {
    vi.useFakeTimers();
    try {
      const showing = teach({ moment: "barracks" });
      act(() => vi.advanceTimersByTime(60_000));
      expect(showing.dismiss).not.toHaveBeenCalled();
      const confirmed = teach({ moment: "explore", status: "completed" });
      act(() => vi.advanceTimersByTime(2_999));
      expect(confirmed.dismiss).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(confirmed.dismiss).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits for a phone's keyboard to close before a confirmed lesson's 3 s begin", () => {
    vi.useFakeTimers();
    const visual = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
    vi.stubGlobal("visualViewport", visual);
    Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 844 });
    Element.prototype.scrollIntoView = () => {};
    const typing = document.body.appendChild(document.createElement("input"));
    const keyboardIs = (height: number) =>
      act(() => {
        visual.height = 844 - height;
        visual.dispatchEvent(new Event("resize"));
      });
    const keyboardRoot = createRoot(document.createElement("div"));
    const Keyboard = () => (useKeyboardInset(), null);
    try {
      act(() => keyboardRoot.render(<Keyboard />));
      typing.focus();
      keyboardIs(336);
      const confirmed = teach({ moment: "explore", status: "completed", phone: true });
      act(() => vi.advanceTimersByTime(60_000));
      expect(confirmed.dismiss).not.toHaveBeenCalled();
      keyboardIs(0);
      act(() => vi.advanceTimersByTime(2_999));
      expect(confirmed.dismiss).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(confirmed.dismiss).toHaveBeenCalledTimes(1);
    } finally {
      keyboardIs(0);
      act(() => keyboardRoot.unmount());
      typing.remove();
      Reflect.deleteProperty(document.documentElement, "clientHeight");
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("folds to a strip over the sheet its lesson asks for, keeping Skip's two steps", () => {
    const { skipAll } = teach({ moment: "barracks", phone: true }, words.build);
    expect(dock()!.dataset.tutorialForm).toBe("strip");
    expect(dock()!.textContent).toContain(words.opening.inSheet.barracks(OPENING_RULES));
    expect(button(words.close)).toBeUndefined();
    expect(button(words.opening.skipTutorial)).toBeUndefined();
    press(words.opening.showLesson);
    press(words.opening.skipTutorial);
    expect(dock()!.textContent).toContain(words.opening.skipFinal);
    expect(skipAll).not.toHaveBeenCalled();
    press(words.opening.skipTutorial);
    expect(skipAll).toHaveBeenCalledTimes(1);
  });

  it("folds to one line over any other sheet, opens again on a press, and folds under the next sheet", () => {
    teach({ moment: "barracks", phone: true }, words.settingsWord);
    expect(dock()!.dataset.tutorialForm).toBe("reminder");
    expect(dock()!.textContent).toContain(words.opening.titles.barracks());
    expect(button(words.close)).toBeUndefined();

    press(words.opening.showLesson);
    expect(dock()!.dataset.tutorialForm).toBe("card");
    teach({ moment: "barracks", phone: true }, words.menu);
    expect(dock()!.dataset.tutorialForm).toBe("reminder");
  });

  const COMPLETING = OPENING_MOMENTS.filter(
    (moment): moment is keyof typeof words.opening.completed => moment in words.opening.completed,
  );
  const sheetsOver = (moment: OpeningMoment) => {
    const spec = OPENING[moment];
    return [null, words.settingsWord, ...("asks" in spec ? [spec.asks.sheet] : [])];
  };

  it.each(COMPLETING)(
    "closes the done %s lesson with its check mark on a phone and a desktop, over every sheet",
    (moment) => {
      const done = words.opening.completed[moment];
      for (const phone of [true, false])
        for (const sheet of nonEmpty(sheetsOver(moment))) {
          const { dismiss } = teach({ moment, phone, status: "completed" }, sheet);
          const where = `${phone ? "phone" : "desktop"} over ${sheet ?? "no sheet"}`;
          expect(dock()!.dataset.tutorialForm, where).not.toBe("reminder");
          expect(dock()!.textContent, where).toContain(done.title);
          expect(dock()!.textContent, where).toContain(
            lineSaid(typeof done.line === "function" ? done.line(OPENING_RULES) : done.line, phone),
          );
          expect(drawn!.surface.querySelector("[data-quest-check]"), where).not.toBeNull();
          expect(asksWhatToDo(), where).toBeUndefined();
          expect(button(words.opening.skipTutorial), where).toBeUndefined();
          press(words.close);
          expect(dismiss, where).toHaveBeenCalledTimes(1);
        }
    },
  );
});

describe("the site alert's offer", () => {
  const offered = () => ({
    line: words.opening.alertOffer,
    accept: words.opening.alertRetry,
    decline: words.opening.alertDecline,
    problem: words.opening.alertProblem.blocked,
    busy: false,
    onAccept: vi.fn(),
    onDecline: vi.fn(),
  });

  it("returns the reminder to its place after the site alert is answered", () => {
    const lesson: LessonShown = {
      moment: "barracks",
      status: "showing",
      rules: OPENING_RULES,
      phone: true,
      onMap: false,
      dismiss: vi.fn(),
    };
    drawn = drawFramePlaceInTestPage("lesson", { phone: true });
    const offer = offered();
    act(() => root.render(<OpeningNotice lesson={lesson} offer={offer} />));
    expect(drawn.surface.textContent).toContain(offer.line);
    expect(dock()).toBeNull();
    act(() => root.render(<OpeningNotice lesson={lesson} />));
    expect(drawn.surface.querySelector("[data-site-alert-offer]")).toBeNull();
    expect(dock()?.textContent).toContain(words.opening.titles.barracks());
  });

  it("waits while a sheet stands over it on a phone, and is back once the sheet closes", () => {
    drawn = drawFramePlaceInTestPage("lesson", { phone: true });
    const showWith = (sheet: boolean) =>
      act(() =>
        root.render(
          <>
            <OpeningNotice lesson={null} offer={offered()} />
            {sheet && (
              <HudSheet label="Sheet" onClose={vi.fn()}>
                <p>sheet</p>
              </HudSheet>
            )}
          </>,
        ),
      );
    const isShown = () => drawn!.surface.querySelector("[data-site-alert-offer]") !== null;
    showWith(true);
    expect(isShown()).toBe(false);
    showWith(false);
    expect(isShown()).toBe(true);
  });

  it("turns the alert on, says what stood in its way, and takes Not now for an answer", () => {
    const offer = offered();
    drawn = drawFramePlaceInTestPage("lesson", { phone: true });
    act(() => root.render(<OpeningNotice lesson={null} offer={offer} />));
    const shown = drawn.surface.querySelector("[data-site-alert-offer]")!;
    expect(shown.textContent).toContain(offer.line);
    expect(shown.textContent).toContain(offer.problem);
    press(offer.accept);
    expect(offer.onAccept).toHaveBeenCalledTimes(1);
    press(offer.decline);
    expect(offer.onDecline).toHaveBeenCalledTimes(1);
  });
});
