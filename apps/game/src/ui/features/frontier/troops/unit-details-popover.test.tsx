import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sharedWords, buildingName, formatPercent, TroopType } from "@bibliothecadao/types";
import { configManager, oathBit } from "@bibliothecadao/eternum";
import { NativeFactStore, nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { GameProvider } from "@/hooks/context/game-context";
import { oathName, oathRule } from "../army/oath-details";
import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { useTooltipStore } from "@/hooks/store/use-tooltip-store";
import { HOLD_MS } from "@/ui/design-system/kit/named-tips";
import { Tooltip } from "@/ui/design-system/molecules/tooltip";
import { words } from "@/ui/design-system/kit/words";

import { troopTraits } from "../deploy/troop-figures";
import { PRESET_TROOP_FIGURES } from "../research/progression-fixture";
import { buildingForTroop } from "./troop-traits-card";
import { UnitDetailsTrigger, type UnitDetailsSubject } from "./unit-details-popover";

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
  useTooltipStore.setState({ tooltip: null });
  vi.useRealTimers();
});

const pointerEvent = (type: string, init: PointerEventInit) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: init.clientX, clientY: init.clientY });
  Object.defineProperty(event, "pointerType", { value: init.pointerType ?? "mouse" });
  return event;
};

const popover = () => document.querySelector<HTMLElement>("[data-unit-details-popover]");

const knightSubject: UnitDetailsSubject = {
  role: "player",
  name: sharedWords.frontierTroopNames[TroopType.Knight].other,
  art: "knight-t1",
  category: TroopType.Knight,
  strength: 1_500,
  figures: PRESET_TROOP_FIGURES,
};

describe("UnitDetailsTrigger", () => {
  it("opens on touch hold at HOLD_MS, suppresses trailing click, context menu, and competing tooltips, and cancels on early release or drag", () => {
    vi.useFakeTimers();
    const onInnerClick = vi.fn();
    act(() =>
      root.render(
        <>
          <Tooltip />
          <UnitDetailsTrigger subject={knightSubject} openOnClick={false}>
            <button type="button" data-tip="Competing slot tip" onClick={onInnerClick}>
              Tile
            </button>
          </UnitDetailsTrigger>
        </>,
      ),
    );
    const trigger = host.querySelector<HTMLElement>("[data-unit-details-trigger]")!;

    act(() => {
      trigger.dispatchEvent(pointerEvent("pointerdown", { pointerType: "touch", clientX: 50, clientY: 50 }));
      vi.advanceTimersByTime(HOLD_MS - 100);
      trigger.dispatchEvent(pointerEvent("pointerup", { pointerType: "touch", clientX: 50, clientY: 50 }));
      vi.advanceTimersByTime(HOLD_MS);
    });
    expect(popover()).toBeNull();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    act(() => {
      trigger.dispatchEvent(pointerEvent("pointerdown", { pointerType: "touch", clientX: 50, clientY: 50 }));
      trigger.dispatchEvent(pointerEvent("pointermove", { pointerType: "touch", clientX: 70, clientY: 50 }));
      vi.advanceTimersByTime(HOLD_MS + 50);
    });
    expect(popover()).toBeNull();

    act(() => {
      trigger.dispatchEvent(pointerEvent("pointerdown", { pointerType: "touch", clientX: 50, clientY: 50 }));
      vi.advanceTimersByTime(HOLD_MS);
    });
    expect(popover()).not.toBeNull();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    const contextEvent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => {
      trigger.dispatchEvent(contextEvent);
    });
    expect(contextEvent.defaultPrevented).toBe(true);

    act(() => {
      host.querySelector("button")!.click();
    });
    expect(onInnerClick).not.toHaveBeenCalled();
  });

  it("opens on desktop hover and click without stacking competing tooltips, and dismisses via Escape, Close button, or outside press", () => {
    vi.useFakeTimers();
    act(() =>
      root.render(
        <>
          <Tooltip />
          <span data-tip="Outer fight side line">
            <UnitDetailsTrigger subject={knightSubject} openOnClick>
              <span>Portrait</span>
            </UnitDetailsTrigger>
          </span>
        </>,
      ),
    );
    const trigger = host.querySelector<HTMLElement>("[data-unit-details-trigger]")!;

    act(() => {
      trigger.dispatchEvent(pointerEvent("pointerover", { pointerType: "mouse" }));
    });
    expect(popover()).not.toBeNull();
    expect(popover()!.getAttribute("role")).toBe("note");
    expect(popover()!.hasAttribute("data-pinned")).toBe(false);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    act(() => {
      trigger.dispatchEvent(pointerEvent("pointerout", { pointerType: "mouse" }));
    });
    expect(popover()).toBeNull();

    act(() => {
      trigger.click();
    });
    expect(popover()).not.toBeNull();
    expect(popover()!.getAttribute("role")).toBe("dialog");
    expect(popover()!.hasAttribute("data-pinned")).toBe(true);

    act(() => {
      popover()!.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!.click();
    });
    expect(popover()).toBeNull();

    act(() => {
      trigger.click();
    });
    expect(popover()).not.toBeNull();
    act(() => {
      popover()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(popover()).toBeNull();

    act(() => {
      trigger.click();
    });
    expect(popover()).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(pointerEvent("pointerdown", { pointerType: "mouse" }));
    });
    expect(popover()).toBeNull();
  });

  it("renders class, plain traits, and building source for every player unit without dot-minus or em-dashes", () => {
    for (const category of [TroopType.Knight, TroopType.Archer, TroopType.Paladin]) {
      const subject: UnitDetailsSubject = {
        role: "player",
        name: sharedWords.frontierTroopNames[category].other,
        art: "knight-t1",
        category,
        strength: 2_000,
        figures: PRESET_TROOP_FIGURES,
      };
      act(() =>
        root.render(
          <UnitDetailsTrigger subject={subject} openOnClick>
            <span>Unit</span>
          </UnitDetailsTrigger>,
        ),
      );
      act(() => {
        host.querySelector<HTMLElement>("[data-unit-details-trigger]")!.click();
      });
      const card = popover()!;
      const traits = troopTraits(category);
      const headline = words.unitDetails.headline(traits, PRESET_TROOP_FIGURES);
      expect(card.textContent).toContain(words.combatMark[traits.mark]);
      expect(card.textContent).toContain(words.unitDetails.classUnit(traits.mark));
      if (headline) expect(card.textContent).toContain(headline);
      expect(card.textContent).toContain(words.unitDetails.strikeRule[traits.mark]);
      if (traits.damageCut) {
        expect(card.textContent).toContain(words.troopTrait.damageValue(traits.damageCut, PRESET_TROOP_FIGURES));
      } else {
        expect(card.textContent).not.toContain(words.unitDetails.rows.damage);
      }
      expect(card.textContent).toContain(buildingName(buildingForTroop(category), true));
      expect(card.textContent).not.toMatch(/full damage|hits together/i);
      expect(card.textContent).not.toContain("· -");
      expect(card.textContent).not.toContain("—");
      act(() => {
        card.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!.click();
      });
    }
  });

  it("renders class, beast rule, guard bonus, and matchup for beasts, Deep guards, and enemy armies", () => {
    const subjects: { subject: UnitDetailsSubject; expectedMark: string; expectedMatchup: string }[] = [
      {
        subject: {
          role: "beast",
          name: "Fairy",
          art: "beast-dark-fey",
          category: TroopType.Archer,
          strength: 1_100,
          figures: PRESET_TROOP_FIGURES,
          vsCategory: TroopType.Knight,
        },
        expectedMark: words.combatMark.bow,
        expectedMatchup: words.unitDetails.matchup.defender,
      },
      {
        subject: {
          role: "deepBeast",
          name: "Wyvern",
          art: "beast-wyvern",
          category: TroopType.Knight,
          strength: 15_000,
          figures: PRESET_TROOP_FIGURES,
          vsCategory: TroopType.Archer,
        },
        expectedMark: words.combatMark.blade,
        expectedMatchup: words.unitDetails.matchup.attacker,
      },
      {
        subject: {
          role: "enemyGuard",
          name: "Vex",
          art: "knight-t1",
          category: TroopType.Knight,
          strength: 1_200,
          figures: PRESET_TROOP_FIGURES,
          vsCategory: TroopType.Knight,
        },
        expectedMark: words.combatMark.blade,
        expectedMatchup: words.unitDetails.matchup.simultaneous,
      },
    ];
    for (const { subject, expectedMark, expectedMatchup } of subjects) {
      act(() =>
        root.render(
          <UnitDetailsTrigger subject={subject} openOnClick>
            <span>Enemy</span>
          </UnitDetailsTrigger>,
        ),
      );
      act(() => {
        host.querySelector<HTMLElement>("[data-unit-details-trigger]")!.click();
      });
      const card = popover()!;
      expect(card.textContent).toContain(subject.name);
      expect(card.textContent).toContain(expectedMark);
      expect(card.textContent).toContain(words.unitDetails.role[subject.role]);
      expect(card.textContent).toContain(expectedMatchup);
      if (subject.role === "enemyGuard") {
        expect(card.textContent).toContain(words.troopTrait.guardValue(PRESET_TROOP_FIGURES));
      }
      expect(card.textContent).not.toMatch(/full damage|hits together/i);
      expect(card.textContent).not.toContain("· -");
      expect(card.textContent).not.toContain("—");
      act(() => {
        card.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!.click();
      });
    }
  });

  it("reads a held Enlightenment as its share of the game's own regen, and Perfection's loss limit after an if", () => {
    const rules = release.definition.rules;
    const store = new NativeFactStore();
    store.applyFacts([
      { model: "GameRegistry", key: "0x3", value: gameRegistryRow() },
      { model: "SliceRules", key: "0x1", value: { ...rules, game_id: 1 } },
    ] as never);
    const activeGame = vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    const regenPerSecond = rules.troop_stamina_config.stamina_gain_per_tick / rules.tick_config.armies_tick_in_seconds;
    act(() =>
      root.render(
        <GameProvider value={{ store } as never} account={{ address: "0x1" } as never}>
          <UnitDetailsTrigger
            subject={{ ...knightSubject, oaths: oathBit(oaths.ENLIGHTENMENT) | oathBit(oaths.PERFECTION) }}
            openOnClick
          >
            <span>Garrison</span>
          </UnitDetailsTrigger>
        </GameProvider>,
      ),
    );
    act(() => host.querySelector<HTMLElement>("[data-unit-details-trigger]")!.click());
    const rowOf = (oath: number) => popover()!.querySelector(`[data-unit-oath="${oath}"]`)?.textContent;
    expect(rowOf(oaths.ENLIGHTENMENT)).toBe(
      `${oathName(oaths.ENLIGHTENMENT)}${formatPercent(oaths.ENLIGHTENMENT_REGEN_STAMINA / 3600 / regenPerSecond, { signed: true })} ${words.pickEffect.oathStaminaRegen}${oathRule(oaths.ENLIGHTENMENT)}`,
    );
    expect(rowOf(oaths.PERFECTION)).toBe(
      `${oathName(oaths.PERFECTION)}${formatPercent((oaths.PERFECTION_PAY_PERCENT - 100) / 100, { signed: true })} ${words.pickEffect.siteRewardsUnderLoss(formatPercent(oaths.PERFECTION_LOSS_PERCENT / 100))}${oathRule(oaths.PERFECTION)}`,
    );
    activeGame.mockRestore();
  });

  it("shows oath-adjusted reveal and attack stamina costs when staminaCosts are provided for a deployed army", () => {
    act(() =>
      root.render(
        <UnitDetailsTrigger
          subject={{
            ...knightSubject,
            staminaCosts: { reveal: 10, attack: 15 },
          }}
          openOnClick
        >
          <span>Oath Army</span>
        </UnitDetailsTrigger>,
      ),
    );
    act(() => {
      host.querySelector<HTMLElement>("[data-unit-details-trigger]")!.click();
    });
    const card = popover()!;
    expect(card.textContent).toContain(words.unitDetails.staminaPerTile(10));
    expect(card.textContent).toContain(words.unitDetails.staminaCost(15));
  });

  it("places the popover beside a desktop HUD sheet so hovering Deploy troop tiles never occludes sheet controls", () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1920 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1080 });
    try {
      act(() =>
        root.render(
          <section data-kit-sheet="">
            <UnitDetailsTrigger subject={knightSubject} openOnClick={false}>
              <button type="button">Scouts</button>
            </UnitDetailsTrigger>
          </section>,
        ),
      );
      const sheet = host.querySelector<HTMLElement>("[data-kit-sheet]")!;
      const trigger = host.querySelector<HTMLElement>("[data-unit-details-trigger]")!;
      vi.spyOn(sheet, "getBoundingClientRect").mockReturnValue(new DOMRect(1500, 72, 400, 340));
      vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(new DOMRect(1660, 140, 180, 92));

      act(() => {
        trigger.dispatchEvent(pointerEvent("pointerover", { pointerType: "mouse" }));
      });
      const card = popover()!;
      expect(card.hasAttribute("data-pinned")).toBe(false);
      expect(card.getAttribute("role")).toBe("note");
      expect(parseInt(card.style.left, 10) + 304).toBeLessThanOrEqual(1500);
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: originalHeight });
    }
  });
});
