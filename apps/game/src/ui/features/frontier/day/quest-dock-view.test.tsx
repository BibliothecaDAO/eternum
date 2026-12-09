import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { words } from "@/ui/design-system/kit/words";
import { aspectName, questCatalog, questLine } from "@bibliothecadao/types";

import { QUEST_DOCK_CASES } from "./quest-dock-fixtures";
import { QuestDockView, type QuestDockProps } from "./quest-dock-view";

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

const draw = (props: QuestDockProps) => act(() => root.render(<QuestDockView {...props} />));
const text = () => host.textContent ?? "";
const reward = (resource: "Labor" | "Essence" | "Fragments") =>
  host.querySelector(`[data-reward="${resource}"]`)?.getAttribute("aria-label");
const button = (name: string) => [...host.querySelectorAll("button")].find((each) => each.textContent?.includes(name));

describe("the quest dock", () => {
  it("has the quest's Aspect speak its name, objective, count and rewards, with no Collect while it runs", () => {
    draw(QUEST_DOCK_CASES["Quest running"]);
    expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe("Prowess: Daily Quest: Camp-breakers");
    const { quest, reading } = QUEST_DOCK_CASES["Quest running"];
    expect(host.querySelector("[data-quest-objective]")?.textContent).toBe(questLine(quest, reading.target));
    expect([...host.querySelectorAll('[role="meter"]')].map((meter) => meter.getAttribute("aria-label"))).toEqual([
      words.dayBanner.count(reading.progress, reading.target, quest.unit),
    ]);
    expect(text()).not.toContain(words.dayBanner.fraction(reading.progress, reading.target));
    expect(reward("Labor")).toBe("8,000 Labor");
    expect(reward("Essence")).toBe("8,000 Essence");
    expect(button("Collect")).toBeUndefined();
  });

  it("shows the quest bonus on the rewards with its source, and drops it once collected", () => {
    const running = QUEST_DOCK_CASES["Quest running"];
    draw({ ...running, reading: { ...running.reading, boost: { source: "seal", percent: 50 } } });
    const mark = host.querySelector('[data-quest-boost="seal"]');
    expect(mark?.getAttribute("aria-label")).toBe(words.dayBanner.questBoostFrom(50, "seal"));
    expect(mark?.textContent).toBe(words.dayBanner.questBoost(50));
    draw({ ...running, reading: { ...running.reading, boost: { source: "boost", percent: 50 } } });
    expect(host.querySelector('[data-quest-boost="boost"]')).not.toBeNull();
    const collected = QUEST_DOCK_CASES["Quest collected"];
    draw({ ...collected, reading: { ...collected.reading!, boost: { source: "seal", percent: 50 } } });
    expect(host.querySelector("[data-quest-boost]")).toBeNull();
    draw(running);
    expect(host.querySelector("[data-quest-boost]")).toBeNull();
  });

  it("collects once the quest is done, and shows a green check once collected", () => {
    const onCollect = vi.fn();
    draw({ ...QUEST_DOCK_CASES["Quest done, Collect waits"], onCollect });
    expect(host.querySelector('[role="meter"]')?.getAttribute("data-tone")).toBe("good");
    act(() => button("Collect")!.click());
    expect(onCollect).toHaveBeenCalledTimes(1);
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("completed");
    draw(QUEST_DOCK_CASES["Quest collected"]);
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("collected");
    expect(host.querySelector('[role="meter"]')?.getAttribute("data-tone")).toBe("good");
    expect(host.querySelector('[data-quest-check="part"]')?.getAttribute("aria-label")).toBe(words.dayBanner.collected);
    expect(host.querySelector('[data-quest-check="lifted"]')).toBeNull();
    expect(button("Collect")).toBeUndefined();
  });

  it("offers Collect again when a second reward waits", () => {
    draw(QUEST_DOCK_CASES["Second reward waits"]);
    expect(button(words.dayBanner.collectAgain)).toBeDefined();
  });

  it("says it is reading, and offers nothing, while the facts are not settled", () => {
    draw(QUEST_DOCK_CASES["Facts not settled"]);
    expect(text()).toContain(words.dayBanner.reading);
    expect(button("Collect")).toBeUndefined();
  });

  it("heads a world bane as a World Event with no Aspect anywhere: head, portrait and quorum", () => {
    draw(QUEST_DOCK_CASES["World bane"]);
    const aside = host.querySelector("aside")!;
    expect(aside.getAttribute("aria-label")).toBe(
      `${words.dayBanner.worldBaneKicker}: ${QUEST_DOCK_CASES["World bane"].bane.name}`,
    );
    expect(aside.getAttribute("data-tone")).toBe("bane");
    expect(host.querySelector(".emissary-dock__medallion")).toBeNull();
    expect(host.querySelector(".emissary-dock__aspect")?.textContent).toBe(words.dayBanner.worldBaneKicker);
    expect(host.querySelector(".emissary-dock__portrait")?.getAttribute("data-icon")).toBe("bane-ash-fall");
    expect(host.querySelector('[role="meter"]')?.getAttribute("data-tone")).toBe("bad");
    const bane = host.querySelector("[data-bane-row]")!;
    expect(bane.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(words.dayBanner.productionBane(50));
    expect(bane.querySelector("[data-aspect-mark]")).toBeNull();
    expect(bane.querySelector('[data-bane-break] [data-icon="people"]')).not.toBeNull();
    expect(bane.querySelector("[data-bane-break]")?.getAttribute("aria-label")).toBe(
      words.dayBanner.baneProgressSpoken(4, 12, "5h"),
    );
    expect(bane.textContent).toBe(
      `▾${words.dayBanner.productionChip(50)}${words.dayBanner.twiceIfBroken}${words.dayBanner.baneProgress(4, 12, "5h")}`,
    );
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("bane");
    const { quest, reading } = QUEST_DOCK_CASES["World bane"];
    expect(host.querySelector("[data-quest-objective]")?.textContent).toBe(
      `${quest.name} · ${questLine(quest, reading.target)}`,
    );
    expect(text()).not.toContain(words.dayBanner.fraction(reading.progress, reading.target));
  });

  it("shows a Team Bane with the crest of the Aspect that sent it beside the quorum", () => {
    draw(QUEST_DOCK_CASES["Team bane"]);
    expect(host.querySelector("aside")?.getAttribute("aria-label")).toBe(
      `${words.dayBanner.teamBaneKicker}: ${words.dayBanner.teamBaneTitle(aspectName(3))}`,
    );
    expect(
      host.querySelector("[data-bane-row] [data-bane-break] [data-aspect-mark]")?.getAttribute("data-aspect-mark"),
    ).toBe("3");
  });

  it("stands blue while the bane holds after your part, cyan while its reward waits, gold once collected, and back to running when the team lifts it first", () => {
    draw(QUEST_DOCK_CASES["World bane, part done"]);
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("bane-held");
    expect(host.querySelector('[role="meter"]')?.getAttribute("data-tone")).toBe("good");
    expect(host.querySelector('[data-quest-check="part"]')?.textContent).toBe(words.dayBanner.yourPartDone);
    expect(host.querySelector('[data-quest-check="lifted"]')).toBeNull();
    expect(host.querySelector("[data-bane-row] [data-aspect-mark]")).toBeNull();

    draw(QUEST_DOCK_CASES["World bane broken, reward waits"]);
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("bane-broken");
    expect(button(words.dayBanner.collectAgain)).toBeDefined();

    draw(QUEST_DOCK_CASES["World bane lifted"]);
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("bane-collected");
    expect(host.querySelector("[data-bane-effect]")?.hasAttribute("data-lifted")).toBe(true);
    expect(host.querySelector("[data-bane-twice]")?.textContent).toBe(words.dayBanner.twiceUnlocked);
    expect(host.querySelector("[data-bane-break]")?.hasAttribute("data-lifted")).toBe(true);
    expect(host.querySelector("[data-bane-break]")?.textContent).toBe(words.dayBanner.baneLifted);
    expect(host.querySelector("[data-bane-row] [data-aspect-mark]")).toBeNull();
    expect(host.querySelector('[data-quest-check="part"]')?.textContent).toBe(words.dayBanner.yourPart);
    expect(host.querySelector('[data-quest-check="lifted"]')?.textContent).toBe(words.dayBanner.baneLifted);

    draw({
      ...QUEST_DOCK_CASES["World bane lifted"],
      standing: "running",
      reading: { progress: 3_000, target: 6_000, reward: { labor: 4_000, essence: 6_000 }, state: "running" },
    });
    expect(host.querySelector("aside")?.getAttribute("data-standing")).toBe("running");
    expect(host.querySelector('[role="meter"]')?.hasAttribute("data-tone")).toBe(false);
    expect(host.querySelector('[data-quest-check="part"]')).toBeNull();
    expect(host.querySelector('[data-quest-check="lifted"]')?.textContent).toBe(words.dayBanner.baneLifted);
  });

  it("writes every quest's line with its target, one at a target of 1 and many above", () => {
    for (const entry of questCatalog) {
      expect(questLine(entry, 1)).toBe(`${entry.verb} 1 ${entry.unit.one}`);
      expect(questLine(entry, 15)).toBe(`${entry.verb} 15 ${entry.unit.other}`);
      expect(words.dayBanner.count(0, 1, entry.unit)).toBe(`0 of 1 ${entry.unit.one}`);
      expect(words.dayBanner.count(3, 12, entry.unit)).toBe(`3 of 12 ${entry.unit.other}`);
    }
  });

  it("shows earned daily-quest Fragments only when positive, including bounded ranges when Welcome Pack cap straddles a day", () => {
    draw(QUEST_DOCK_CASES["Quest done, Collect waits"]);
    expect(reward("Fragments")).toBeUndefined();

    draw(QUEST_DOCK_CASES["Quest done, storage full"]);
    expect(reward("Fragments")).toBe(words.dayBanner.fragmentReward({ min: 40, max: 40 }));
    expect(host.querySelector('[data-reward="Fragments"]')?.textContent).toBe(
      words.dayBanner.fragmentRewardShort({ min: 40, max: 40 }),
    );
    expect(host.querySelector('[data-reward="Fragments"] [data-icon]')?.getAttribute("data-icon")).toBe("fragment");

    draw({
      ...QUEST_DOCK_CASES["Quest done, storage full"],
      reading: {
        ...QUEST_DOCK_CASES["Quest done, storage full"].reading,
        reward: { labor: 1_500, essence: 1_500, fragments: { min: 20, max: 40 } },
      },
    });
    expect(reward("Fragments")).toBe(words.dayBanner.fragmentReward({ min: 20, max: 40 }));
    expect(host.querySelector('[data-reward="Fragments"]')?.textContent).toBe(
      words.dayBanner.fragmentRewardShort({ min: 20, max: 40 }),
    );
  });

  it("warns before collecting at storage cap and guards Collect with a two-tap confirmation", () => {
    const onCollect = vi.fn();
    draw({ ...QUEST_DOCK_CASES["Quest done, storage full"], onCollect });
    const warning = host.querySelector('[data-quest-cap-warning][role="alert"]');
    expect(warning?.textContent).toContain(
      words.dayBanner.storageOverflow(QUEST_DOCK_CASES["Quest done, storage full"].reading.overflow),
    );

    act(() => button(words.dayBanner.collect)!.click());
    expect(onCollect).not.toHaveBeenCalled();
    expect(button(words.cancel)).toBeDefined();
    expect(button(words.dayBanner.collectAnyway)).toBeDefined();

    act(() => button(words.cancel)!.click());
    expect(onCollect).not.toHaveBeenCalled();
    expect(button(words.dayBanner.collect)).toBeDefined();
    expect(button(words.dayBanner.collectAnyway)).toBeUndefined();

    act(() => button(words.dayBanner.collect)!.click());
    act(() => button(words.dayBanner.collectAnyway)!.click());
    expect(onCollect).toHaveBeenCalledTimes(1);

    draw({
      ...QUEST_DOCK_CASES["Quest done, storage full"],
      reading: {
        ...QUEST_DOCK_CASES["Quest done, storage full"].reading,
        overflow: { labor: 1_500, essence: 500 },
      },
      onCollect,
    });
    expect(host.querySelector("[data-quest-cap-warning]")?.textContent).toContain(
      words.dayBanner.storageOverflow({ labor: 1_500, essence: 500 }),
    );

    draw({
      ...QUEST_DOCK_CASES["Quest done, storage full"],
      reading: {
        ...QUEST_DOCK_CASES["Quest done, storage full"].reading,
        state: "running",
      },
      onCollect,
    });
    expect(host.querySelector("[data-quest-cap-warning]")).toBeNull();
  });
});
