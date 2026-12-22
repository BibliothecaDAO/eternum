import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drawFramePlaceInTestPage, picturesInFramePlace } from "@/testing/game-interface";
import { aspectMeaning, type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import { aspectName, questCatalog, questLine } from "@bibliothecadao/types";

import { QUEST_DOCK_CASES } from "./quest-dock-fixtures";
import { QuestDockView, type QuestDockProps } from "./quest-dock-view";

let frame: ReturnType<typeof drawFramePlaceInTestPage>;
let root: Root;
beforeEach(() => {
  frame = drawFramePlaceInTestPage("quest", { phone: false });
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  act(() => root.unmount());
  frame.close();
});

const reopen = () => {
  frame.close();
  frame = drawFramePlaceInTestPage("quest", { phone: false });
};
const draw = (props: QuestDockProps) => act(() => root.render(<QuestDockView {...props} />));
const panel = () => frame.surface.querySelector("[data-daily-quest]");
const standing = () => panel()?.getAttribute("data-standing");
const check = () => frame.surface.querySelector("[data-quest-check] [aria-label]")?.getAttribute("aria-label");
const claims = () =>
  [...frame.surface.querySelectorAll("button")].filter(({ textContent }) =>
    [words.dayBanner.claim, words.dayBanner.claimTwice].some((word) => word === textContent),
  );
const draws = (icon: IconMeaning, size?: 256) =>
  picturesInFramePlace("quest", { phone: false }).includes(iconUrl(icon, size));
const text = () => frame.surface.textContent ?? "";
const reward = (resource: "Labor" | "Essence" | "Fragments") =>
  frame.surface.querySelector(`[data-reward="${resource}"]`)?.getAttribute("aria-label");
const button = (name: string) =>
  [...frame.surface.querySelectorAll("button")].find((each) => each.textContent?.includes(name));

describe("the quest dock", () => {
  it("reads the objective, then the progress, then the rewards in full on the quest's colour, with no Claim while it runs", () => {
    draw(QUEST_DOCK_CASES["Quest running"]);
    const aside = panel()!;
    expect(aside.getAttribute("aria-label")).toBe(
      `${words.dayBanner.quest}: ${QUEST_DOCK_CASES["Quest running"].quest.name}`,
    );
    const { quest, reading } = QUEST_DOCK_CASES["Quest running"];
    expect(frame.surface.querySelector("[data-quest-objective]")?.textContent).toBe(questLine(quest, reading.target));
    expect(
      [...frame.surface.querySelectorAll('[role="meter"]')].map((meter) => meter.getAttribute("aria-label")),
    ).toEqual([words.dayBanner.count(reading.progress, reading.target, quest.unit)]);
    expect(text()).toContain(words.dayBanner.fractionFull(reading.progress, reading.target));
    const [objective, track, rewards] = ["[data-quest-objective]", '[role="meter"]', "[data-quest-rewards]"].map(
      (row) => frame.surface.querySelector(row)!,
    );
    expect(objective.compareDocumentPosition(track) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(track.compareDocumentPosition(rewards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reward("Labor")).toBe("1,000 Labor");
    expect(reward("Essence")).toBe("1,000 Essence");
    expect(frame.surface.querySelector('[data-reward="Labor"]')?.textContent).toBe("1,000");
    expect(claims()).toEqual([]);
    expect(frame.surface.querySelector("[data-quest-check]")).toBeNull();
  });

  it("tells the days before that count too on Upgrade, and nothing more on a quest of today alone", () => {
    draw(QUEST_DOCK_CASES["Upgrade running, its past days told"]);
    expect(frame.surface.querySelector("[data-quest-detail]")?.textContent).toBe(
      words.dayBanner.upgradeDetail(nativeQuestConstants.UPGRADE_DAYS_BEFORE + 1),
    );
    draw(QUEST_DOCK_CASES["Quest running"]);
    expect(frame.surface.querySelector("[data-quest-detail]")).toBeNull();
  });

  it("reads the rewards short (1K) only while the row does not fit them in full", () => {
    vi.stubGlobal("innerWidth", 280);
    reopen();
    const done = QUEST_DOCK_CASES["Quest done, Claim waits"];
    draw(done);
    expect(frame.surface.querySelector('[data-reward="Labor"]')?.textContent).toBe("1K");
    expect(reward("Labor")).toBe("1,000 Labor");
    vi.unstubAllGlobals();
    reopen();
    draw({ ...done, reading: { ...done.reading, reward: { labor: 9_000, essence: 9_000 } } });
    expect(frame.surface.querySelector('[data-reward="Labor"]')?.textContent).toBe("9,000");
  });

  it("shows the quest bonus on the rewards with its source, and hides it in its place once claimed", () => {
    const running = QUEST_DOCK_CASES["Quest running"];
    draw({ ...running, reading: { ...running.reading, boost: { source: "seal", percent: 50 } } });
    const mark = frame.surface.querySelector('[data-quest-boost="seal"]');
    expect(mark?.getAttribute("aria-label")).toBe(words.dayBanner.questBoostFrom(50, "seal"));
    expect(mark?.textContent).toBe(words.dayBanner.questBoost(50));
    draw({ ...running, reading: { ...running.reading, boost: { source: "boost", percent: 50 } } });
    expect(frame.surface.querySelector('[data-quest-boost="boost"]')).not.toBeNull();
    const collected = QUEST_DOCK_CASES["Quest claimed"];
    draw({ ...collected, reading: { ...collected.reading!, boost: { source: "seal", percent: 50 } } });
    expect(frame.surface.querySelector("[data-quest-boost]")).toBeNull();
    draw(running);
    expect(frame.surface.querySelector("[data-quest-boost]")).toBeNull();
  });

  it("claims once the quest is done, on the done colour, and wears the Claimed stamp on the claimed colour after", () => {
    const onCollect = vi.fn();
    draw({ ...QUEST_DOCK_CASES["Quest done, Claim waits"], onCollect });
    act(() => button(words.dayBanner.claim)!.click());
    expect(onCollect).toHaveBeenCalledTimes(1);
    expect(standing()).toBe("completed");
    draw(QUEST_DOCK_CASES["Quest claimed"]);
    expect(standing()).toBe("collected");
    expect(check()).toBe(words.dayBanner.claimed);
    expect(frame.surface.querySelector("[data-quest-check]")?.textContent).toBe("");
    expect(frame.surface.textContent).not.toContain(words.dayBanner.claimed);
    expect(claims()).toEqual([]);
  });

  it("offers Claim 2× when a second reward waits", () => {
    draw(QUEST_DOCK_CASES["Second reward waits"]);
    expect(button(words.dayBanner.claimTwice)).toBeDefined();
  });

  it("says it is reading, and offers nothing, while the facts are not settled", () => {
    draw(QUEST_DOCK_CASES["Facts not settled"]);
    expect(text()).toContain(words.dayBanner.reading);
    expect(claims()).toEqual([]);
  });

  it("heads a world bane with its painting, its quest's icon beside it and one ribbon: the effect and the quorum, no time left", () => {
    draw(QUEST_DOCK_CASES["World bane"]);
    const aside = panel()!;
    expect(aside.getAttribute("aria-label")).toBe(
      `${words.dayBanner.worldBaneKicker}: ${QUEST_DOCK_CASES["World bane"].bane.name}`,
    );
    const { quest, reading } = QUEST_DOCK_CASES["World bane"];
    expect(draws("bane-ash-fall", 256)).toBe(true);
    expect(draws(quest.icon)).toBe(true);
    expect(draws(aspectMeaning(QUEST_DOCK_CASES["World bane"].speaker))).toBe(false);
    const ribbon = frame.surface.querySelector("[data-bane-row] [aria-label]")!;
    expect(ribbon.getAttribute("aria-label")).toBe(
      `${words.dayBanner.productionBane(50)} · ${words.dayBanner.baneProgressSpoken(4, 12)}`,
    );
    expect(draws("people")).toBe(true);
    expect(ribbon.textContent).toBe(`${words.dayBanner.productionChip(50)}${words.dayBanner.baneProgress(4, 12)}`);
    expect(frame.surface.querySelector("[data-bane-twice] [aria-label]")?.getAttribute("aria-label")).toBe(
      words.dayBanner.twiceIfBroken,
    );
    expect(standing()).toBe("bane");
    expect(frame.surface.querySelector("[data-quest-objective]")?.textContent).toBe(questLine(quest, reading.target));
  });

  it("shows a Team Bane with the crest of the Aspect that sent it in its ribbon", () => {
    draw(QUEST_DOCK_CASES["Team bane"]);
    expect(panel()?.getAttribute("aria-label")).toBe(`${words.dayBanner.teamBaneKicker}: ${aspectName(3)}`);
    expect(draws(aspectMeaning(3))).toBe(true);
  });

  it("stands orange with the check while the bane holds after your part, green with Claim 2× while its reward waits, gold once claimed, and back to the quest's colour when the team breaks it first", () => {
    draw(QUEST_DOCK_CASES["World bane, part done"]);
    expect(check()).toBe(words.dayBanner.claimed);

    draw(QUEST_DOCK_CASES["World bane broken, reward waits"]);
    expect(frame.surface.querySelector("[data-bane-row]")?.textContent).toBe(words.dayBanner.brokenTwice);
    expect(button(words.dayBanner.claimTwice)).toBeDefined();
    expect(frame.surface.querySelector("[data-bane-twice]")).toBeNull();

    draw(QUEST_DOCK_CASES["World bane lifted"]);
    expect(frame.surface.querySelector("[data-bane-row]")?.textContent).toBe(words.dayBanner.baneLifted);
    expect(check()).toBe(words.dayBanner.claimed);

    draw({
      ...QUEST_DOCK_CASES["World bane lifted"],
      standing: "running",
      reading: { progress: 3_000, target: 6_000, reward: { labor: 4_000, essence: 6_000 }, state: "running" },
    });
    expect(frame.surface.querySelector("[data-bane-row]")?.textContent).toBe(words.dayBanner.baneLifted);
    expect(frame.surface.querySelector("[data-quest-check]")).toBeNull();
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
    draw(QUEST_DOCK_CASES["Quest done, Claim waits"]);
    expect(reward("Fragments")).toBeUndefined();

    draw(QUEST_DOCK_CASES["Quest done, storage full"]);
    expect(reward("Fragments")).toBe(words.dayBanner.fragmentReward({ min: 40, max: 40 }));
    expect(frame.surface.querySelector('[data-reward="Fragments"]')?.textContent).toBe(
      words.dayBanner.fragmentRewardShort({ min: 40, max: 40 }),
    );
    expect(draws("fragment")).toBe(true);

    draw({
      ...QUEST_DOCK_CASES["Quest done, storage full"],
      reading: {
        ...QUEST_DOCK_CASES["Quest done, storage full"].reading,
        reward: { labor: 1_500, essence: 1_500, fragments: { min: 20, max: 40 } },
      },
    });
    expect(reward("Fragments")).toBe(words.dayBanner.fragmentReward({ min: 20, max: 40 }));
    expect(frame.surface.querySelector('[data-reward="Fragments"]')?.textContent).toBe(
      words.dayBanner.fragmentRewardShort({ min: 20, max: 40 }),
    );
  });

  it("warns before claiming at storage cap and guards Claim with a two-tap confirmation", () => {
    const onCollect = vi.fn();
    draw({ ...QUEST_DOCK_CASES["Quest done, storage full"], onCollect });
    const warning = frame.surface.querySelector('[data-quest-cap-warning] [role="alert"]');
    expect(warning?.textContent).toContain(
      words.dayBanner.storageOverflow(QUEST_DOCK_CASES["Quest done, storage full"].reading.overflow),
    );
    expect(frame.surface.querySelector('[role="meter"]')).toBeNull();
    expect(frame.surface.querySelector("[data-quest-objective]")).not.toBeNull();

    act(() => button(words.dayBanner.claim)!.click());
    expect(onCollect).not.toHaveBeenCalled();
    expect(button(words.cancel)).toBeDefined();
    expect(claims()).toHaveLength(1);

    act(() => button(words.cancel)!.click());
    expect(onCollect).not.toHaveBeenCalled();
    expect(button(words.cancel)).toBeUndefined();

    act(() => button(words.dayBanner.claim)!.click());
    act(() => button(words.dayBanner.claim)!.click());
    expect(onCollect).toHaveBeenCalledTimes(1);

    draw({
      ...QUEST_DOCK_CASES["Quest done, storage full"],
      reading: {
        ...QUEST_DOCK_CASES["Quest done, storage full"].reading,
        overflow: { labor: 1_500, essence: 500 },
      },
      onCollect,
    });
    expect(frame.surface.querySelector("[data-quest-cap-warning]")?.textContent).toContain(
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
    expect(frame.surface.querySelector("[data-quest-cap-warning]")).toBeNull();
    expect(frame.surface.querySelector("[data-quest-objective]")).not.toBeNull();
  });
});
