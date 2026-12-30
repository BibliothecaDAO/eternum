import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { realmWait } from "@/ui/design-system/kit/reasons";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { dayOf } from "@bibliothecadao/eternum";
import { sharedWords, TroopType } from "@bibliothecadao/types";

import { EARLY_REALM, MID_REALM } from "../research/progression-fixture";
import { canResearchNow, readResearchTree } from "../research/research-tree";
import { ArmyCard, OpenSlotCard } from "./army-row";
import { ArmyToken, OpenSlot } from "./army-token";
import { dayClock, dayBounds, endedDay, seasonDay } from "./day-clock";
import { armyName } from "./dock-armies";
import { useOnePanel } from "./one-panel";
import { type StoreReading, storeLine, storeRateText } from "./status-strip";

const text = (markup: string) => new DOMParser().parseFromString(markup, "text/html").body.textContent ?? "";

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

describe("the day clock", () => {
  const rules = {
    dayUnitSeconds: 4 * 3_600,
    seed: 1n,
    startMainAt: 0,
    scheduledEndAt: 21 * 20 * 14_400,
    endAt: 21 * 20 * 14_400,
  };

  it("counts days from one on the season's calendar, ends today with its day and says how long tomorrow lasts", () => {
    const eleventh = dayOf(rules, 0)!;
    let today = eleventh;
    for (let index = 0; index < 11; index += 1) today = dayOf(rules, today.end)!;
    const now = today.start + 3_600;
    const clock = dayClock(rules, now);
    const tomorrow = dayOf(rules, today.end)!;
    expect(clock.day).toBe(12);
    expect(clock.endsAt).toBe(today.end);
    expect(clock.secondsLeft).toBe(today.end - now);
    expect(clock.tomorrowSeconds).toBe(tomorrow.end - tomorrow.start);
    expect(clock.shareLeft).toBeCloseTo((today.end - now) / (today.end - today.start));
    expect(clock.tone).toBe("calm");
  });

  it("turns ember in the last hour, and knows nothing before the season starts", () => {
    expect(dayClock(rules, dayOf(rules, 0)!.end - 600).tone).toBe("ember");
    const before = dayClock({ ...rules, startMainAt: 10 * 16 * 3_600 }, 3_600);
    expect(before.day).toBeUndefined();
    expect(before.endsAt).toBeUndefined();
  });
});

describe("the status strip", () => {
  it("says a store in one line: what it holds of its limit, its rate and when it is full", () => {
    const wheat: StoreReading = { kind: "wheat", amount: 1_771, limit: 6_000, tone: "calm", flyTarget: "wheat" };
    expect(storeLine({ ...wheat, perHour: 302, fullIn: 14 * 3_600 })).toBe(
      "Wheat 1,771 of 6,000 · +5/min · Full in 14h",
    );
    expect(storeLine({ ...wheat, amount: 4_800, tone: "amber", perHour: 302, fullIn: 1_800 })).toBe(
      "Wheat 4,800 of 6,000 (80%) · +5/min · Full in 30m",
    );
    expect(storeLine({ ...wheat, amount: 5_975, tone: "amber", perHour: 302, fullIn: 300 })).toBe(
      "Wheat 5,975 of 6,000 (99%) · +5/min · Full in 5m",
    );
    expect(storeLine({ ...wheat, amount: 6_000, tone: "amber", perHour: 302, fullIn: 0 })).toBe(
      "Wheat 6,000 of 6,000 · Full",
    );
    // No building makes it: no rate to say, and no moment it fills.
    expect(storeLine(wheat)).toBe("Wheat 1,771 of 6,000");
    // Essence has no limit.
    expect(storeLine({ ...wheat, kind: "essence", amount: 18_250, limit: undefined })).toBe("Essence 18,250");
    expect(storeLine({ ...wheat, amount: undefined })).toBe("Wheat — of 6,000");
  });

  const store = (kind: StoreReading["kind"], amount: number | undefined, limit?: number): StoreReading => ({
    kind,
    amount,
    limit,
    tone: "calm",
    flyTarget: `test-${kind}`,
  });

  it("formats store rates through one helper", () => {
    expect(storeRateText({ ...store("labor", 100, 1_000), perHour: 180 })).toBe("+3/min");
    expect(storeRateText({ ...store("troops", 100, 1_000), perHour: 100 })).toBe("+1.7/min");
    expect(storeRateText({ ...store("labor", 1_000, 1_000), perHour: 180, fullIn: 0 })).toBeNull();
    expect(storeRateText({ ...store("labor", 100, 1_000), perHour: 0 })).toBeNull();
  });
});

describe("the army token", () => {
  // Frontier's explore costs 20 stamina (config/source/frontier/base.ts).
  const token = (stamina: { current: number; max: number }) =>
    renderToStaticMarkup(
      <ArmyToken
        label="Army 1"
        art={undefined}
        stamina={{ ...stamina, perExplore: 20 }}
        troops={5_000}
        selected={false}
      />,
    );
  /** The bar's segments as drawn: each one's length (its flex-grow) and fill. */
  const staminaFills = (markup: string) =>
    [...markup.matchAll(/role="meter"[^>]*><i[^>]*width:([\d.]+)%/g)].map(([, fill]) => Number(fill));

  it("wears no XP number, its stamina one unbroken bar, and its troops", () => {
    const markup = token({ current: 60, max: 120 });
    // The owner, 13 November 2026: no XP number on the army; its way to the next point is a ring.
    expect(text(markup)).toBe("5,000");
    expect(markup).toContain('role="group"');
    expect(staminaFills(markup)).toEqual([50]);
    expect(staminaFills(token({ current: 90, max: 150 }))).toEqual([60]);
  });

  it("reads an army on a desktop's card: its title and its stamina exact", () => {
    const onPick = vi.fn();
    act(() =>
      root.render(
        <ArmyCard
          label="Army 2"
          number={2}
          art={undefined}
          stamina={{ current: 90, max: 150, perExplore: 20 }}
          selected
          onPick={onPick}
        />,
      ),
    );
    expect(host.textContent).toContain("Army 2");
    expect(host.textContent).toContain("90/150");
    const meter = host.querySelector('[role="meter"]')!;
    expect([meter.getAttribute("aria-valuenow"), meter.getAttribute("aria-valuemax")]).toEqual(["90", "150"]);
    const card = host.querySelector<HTMLButtonElement>('button[aria-label="Army 2"]')!;
    expect(card.getAttribute("aria-pressed")).toBe("true");
    act(() => card.click());
    expect(onPick).toHaveBeenCalled();
  });

  it("is picked with a tap, and an open slot opens Deploy", () => {
    const onPick = vi.fn();
    const onDeploy = vi.fn();
    act(() =>
      root.render(
        <>
          <ArmyToken label="Army 1" art={undefined} stamina={undefined} troops={undefined} selected onPick={onPick} />
          <OpenSlot label="Deploy" pulse onDeploy={onDeploy} />
        </>,
      ),
    );
    const [token, slot] = host.querySelectorAll("button");
    expect(token.textContent).toBe("—");
    expect(token.getAttribute("aria-pressed")).toBe("true");
    act(() => token.click());
    act(() => slot.click());
    expect(onPick).toHaveBeenCalled();
    expect(onDeploy).toHaveBeenCalled();
  });
});

describe("an open slot whose army is being deployed", () => {
  it("says Deploying… on its Deploy and cannot be pressed until the deploy's outcome", () => {
    const onDeploy = vi.fn();
    act(() => root.render(<OpenSlotCard number={2} filling="Deploying…" onDeploy={onDeploy} />));
    const deploy = host.querySelector("button")!;
    expect(host.textContent).toContain("Slot 2 · Open");
    expect(deploy.getAttribute("aria-label")).toBe("Deploy");
    expect(deploy.dataset.kind).toBe("secondary");
    expect(deploy.getAttribute("aria-busy")).toBe("true");
    expect(deploy.textContent).toBe("Deploying…");
    act(() => deploy.click());
    expect(onDeploy).not.toHaveBeenCalled();
  });
});

describe("the phone tab bar", () => {
  it("names an army by its troops", () => {
    expect(armyName(TroopType.Paladin, 6_938)).toBe(`6,938 ${sharedWords.frontierTroopNames[TroopType.Paladin].other}`);
    expect(armyName(TroopType.Archer, 1)).toBe(`1 ${sharedWords.frontierTroopNames[TroopType.Archer].one}`);
  });

  it("dots Research only while a node can be researched now", () => {
    expect(canResearchNow(readResearchTree(EARLY_REALM))).toBe(false);
    expect(canResearchNow(readResearchTree(MID_REALM))).toBe(true);
    expect(canResearchNow(undefined)).toBe(false);
  });
});

describe("the HUD's surfaces", () => {
  it("lets go of the tapped plot when a surface opens, so one sheet stands at a time", () => {
    const Host = () => {
      const { openSurface } = useOnePanel(null);
      return (
        <button type="button" onClick={() => openSurface("research")}>
          Research
        </button>
      );
    };
    useUIStore.getState().setSelectedBuildingHex({ structureId: 7, innerCol: 10, innerRow: 10 });
    act(() => root.render(<Host />));
    act(() => host.querySelector("button")!.click());
    expect(useUIStore.getState().selectedBuildingHex).toBeNull();
  });
});

describe("the wait for a cost", () => {
  it("waits for wheat at the farms' rate, none for wheat already held or unknown, and says when none is coming", () => {
    const stock = (held: number | undefined, perHour: number | undefined) => ({ held, perHour, limit: undefined });
    expect(realmWait(stock(40, 900), 100)).toBe(240);
    expect(realmWait(stock(100, 900), 100)).toBeUndefined();
    expect(realmWait(stock(undefined, 900), 100)).toBeUndefined();
    expect(realmWait(stock(40, 0), 100)).toBe("never");
    expect(realmWait(stock(40, undefined), 100)).toBe("never");
  });
});

it.each([81, 84, 85])("shows the last %ih day with its real countdown and no tomorrow", (hours) => {
  const endAt = hours * 3600;
  const calendar = { seed: 0x5eedn, startMainAt: 0, scheduledEndAt: endAt, endAt, dayUnitSeconds: 7200 };
  const clock = dayClock(calendar, endAt - 600);
  const day = hours === 81 ? 10 : 11;
  expect(clock).toMatchObject({ day, endsAt: endAt, secondsLeft: 600, tomorrowSeconds: undefined, tone: "ember" });
  expect(seasonDay(calendar, endAt - 1)).toEqual({ day, lastDay: day });
  const start = (hours === 81 ? 68 : 80) * 3600;
  expect(dayBounds(calendar, endAt + 1, day)).toEqual({ start, end: endAt });
  expect(endedDay(calendar, endAt)).toBeNull();
  expect(dayClock(calendar, endAt).day).toBeUndefined();
});
