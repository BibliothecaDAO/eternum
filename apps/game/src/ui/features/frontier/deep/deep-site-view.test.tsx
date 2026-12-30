import { DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { pressFocusedEnter } from "../transfer-keyboard-fixture";
import { ActionNotAppliedError } from "@/sync/action-outcome";
import { toast } from "@/ui/features/event-feed/notify";
import { message, ActionRefusedError } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aspectName, DEEP_BEASTS, formatDuration, formatExact } from "@bibliothecadao/types";
import { emptyTransferLoadout } from "@bibliothecadao/eternum";
import { nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { oathEffectDescription, oathName, oathRule } from "../army/oath-details";
import { relicBoostCompactStat } from "../relics/relic-catalog";

import { words } from "@/ui/design-system/kit/words";
import { DEEP_RULES } from "../../../../../../../packages/core/src/test-support/deep-rules";
import { DEEP_SITE_CASES, deepTransferFixture } from "./deep-site-fixtures";
import type { DeepSide, DeepSiteProps } from "./deep-site-props";
import { DeepSiteView } from "./deep-site-view";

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

const draw = (props: DeepSiteProps) =>
  act(() =>
    root.render(
      <>
        <DeepSiteView {...props} />
        <DrawnSheet />
      </>,
    ),
  );
const text = () => seenText(document.body);
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>("section[role=dialog] button")];
const labels = (names: string[]) =>
  buttons().filter((button) => names.some((name) => button.textContent?.startsWith(name)));
const seenIn = (within: ParentNode | null | undefined, mark: string) => {
  const found = within?.querySelector(mark);
  return found ? seenText(found) : undefined;
};
const detailsOf = (mark: string) => document.querySelector(`${mark} [data-unit-details-popover]`)!;
const tiles = () =>
  [...document.querySelectorAll<HTMLElement>("[data-deep-guards] [data-deep-tile]")].map((tile) => ({
    kind: tile.hasAttribute("data-deep-beast")
      ? "beast"
      : tile.hasAttribute("data-guard-slot")
        ? tile.getAttribute("data-side")
        : tile.getAttribute("data-empty"),
    first: tile.hasAttribute("data-first"),
    count: seenIn(tile, "[data-slot-count]"),
    owner: seenIn(tile, "[data-slot-owner]"),
    drain: seenIn(tile, "[data-slot-drain]"),
    button: tile.tagName === "BUTTON",
  }));
const LOSS = DEEP_SITE_CASES["Hyperstructure archive, open, its beast, army in reach"].rates.baseDrain;
const slotDrain = words.deep.slotDrain(LOSS, "2m");
const VITRIOL_LOSS = LOSS - Math.min(LOSS, oaths.VITRIOL_TROOPS_PER_TICK);
const vitriolDrain = words.deep.slotDrain(VITRIOL_LOSS, "2m");

describe("a Deep site's card", () => {
  it("names an unclaimed site and its ring, pays per army tick, and shows its beast with no empty places", () => {
    draw({ ...DEEP_SITE_CASES["Hyperstructure archive, open, its beast, army in reach"], order: "pickArmy" });
    expect(document.querySelector("[role=dialog]")?.getAttribute("aria-label")).toBe(message("deepSite.foundation"));
    expect(text()).toContain(words.deep.tag.heart);
    expect(document.querySelector("[data-deep-holder]")).toBeNull();
    expect([...document.querySelectorAll("[data-rate]")].map((rate) => rate.getAttribute("data-rate"))).toEqual([
      "height",
    ]);
    expect(text()).toContain(words.deep.purpose.foundation);
    expect(document.querySelector("[data-deep-beast]")?.getAttribute("aria-label")).toBe(
      `${DEEP_BEASTS.foundation.name} ${formatExact(15_000)}`,
    );
    expect(text()).toContain(words.deep.guardCount(1, 4));
    expect(tiles()).toEqual([]);
    expect(document.querySelector("[data-deep-day-end]")).toBeNull();
  });

  it("orders the attack on a beast under its own name, the guards counted beside it", () => {
    const onAct = vi.fn();
    draw({
      ...DEEP_SITE_CASES["Hyperstructure archive, the beast's fight forecast"],
      order: { kind: "attack", verb: "attack", stamina: 30, onAct },
    });
    expect(seenIn(document, "[data-deep-guards-head]")).toBe(words.deep.guardCount(1, 4));
    act(() => labels([words.deep.attack])[0]!.click());
    expect(onAct).toHaveBeenCalledTimes(1);
  });

  it("shows the site's ring, and its holder by side, name and Aspect", () => {
    const fixture = DEEP_SITE_CASES["Altar of banes held by a rival Aspect, attack ready"];
    const { ownerName, aspectId } = fixture.guard;
    for (const side of ["own", "ally", "rival", "held"] satisfies DeepSide[]) {
      draw({ ...fixture, guard: { ...fixture.guard, side }, order: "pickArmy" });
      const holder = document.querySelector("[data-deep-holder]")!;
      expect([holder.getAttribute("data-side"), seenText(holder)]).toEqual([
        side,
        `${words.deep.side[side]}${ownerName}· ${aspectName(aspectId)}`,
      ]);
      expect(text()).toContain(words.deep.tag.ring(fixture.ring));
    }
    expect(tiles().flatMap(({ owner }) => owner ?? [])).toEqual(
      fixture.guard.slots.toSorted((left, right) => right.slot - left.slot).map((slot) => slot.ownerName),
    );
  });

  it("shows own slot with Reinforce, disables other empty Add slots with one-slot reason, inspects Oaths/relics, and confirms a destructive transfer", async () => {
    const onGuard = vi.fn();
    const onWithdraw = vi.fn();
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held by the player and an ally, army beside"];
    draw({
      ...fixture,
      order: {
        ...fixture.order,
        guard: { ...fixture.order.guard, onSend: onGuard },
        withdraw: { ...fixture.order.withdraw, onSend: onWithdraw },
      },
    });
    expect(document.querySelector("[data-deep-holder]")?.textContent).toContain(words.deep.side.own);
    expect(document.querySelector("[data-deep-holder]")?.textContent).toContain(`Kael· ${aspectName(2)}`);
    expect(document.querySelector("[data-deep-day-end]")?.textContent).toBe(words.deep.dayEndLost);
    expect(tiles()).toEqual([
      {
        kind: "ally",
        first: true,
        count: formatExact(800),
        owner: "Mira",
        drain: slotDrain,
        button: false,
      },
      {
        kind: "own",
        first: false,
        count: formatExact(1_498),
        owner: words.you,
        drain: vitriolDrain,
        button: false,
      },
      {
        kind: "disabled",
        first: false,
        count: undefined,
        owner: undefined,
        drain: undefined,
        button: false,
      },
      {
        kind: "disabled",
        first: false,
        count: undefined,
        owner: undefined,
        drain: undefined,
        button: false,
      },
    ]);
    expect(
      [...document.querySelectorAll('[data-empty="disabled"]')].map((node) => [
        seenText(node),
        node.getAttribute("aria-label"),
      ]),
    ).toEqual(
      Array.from({ length: 2 }, () => [words.slotEmpty, `${words.slotEmpty} · ${words.deep.oneSlotPerPlayer}`]),
    );

    const expectedTime = formatDuration(Math.ceil(1_498 / VITRIOL_LOSS) * 120, { days: false });
    expect(labels([words.deep.reinforceShort, words.deep.withdraw]).map(seenText)).toEqual([
      words.deep.withdraw,
      words.deep.reinforceShort,
    ]);

    const typeTransfer = (amount: number) => {
      const input = document.querySelector<HTMLInputElement>("[data-deep-transfer] input:not([type=range])")!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(amount));
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    const confirmButton = () => buttons().at(-1)!;
    act(() => labels([words.deep.reinforceShort])[0]!.click());
    expect(document.querySelector("[data-deep-transfer='guard']")).not.toBeNull();
    expect(labels([words.deep.withdraw])).toHaveLength(0);
    expect(labels([words.cancel])).toHaveLength(1);
    expect(document.querySelector("[data-deep-holder]")).toBeNull();
    expect(tiles()).toHaveLength(0);
    expect(document.querySelector("[data-deep-day-end]")?.textContent).toBe(words.deep.dayEndLost);
    act(() => labels([words.cancel])[0]!.click());
    expect(document.querySelector("[data-deep-holder]")).not.toBeNull();
    expect(tiles()).toHaveLength(4);
    act(() => labels([words.deep.reinforceShort])[0]!.click());
    const input = document.querySelector<HTMLInputElement>("[data-deep-transfer] input:not([type=range])")!;
    const slider = document.querySelector<HTMLInputElement>("[data-deep-transfer] input[type='range']")!;
    expect(input.value).toBe("1");
    expect(slider.value).toBe("1");
    expect(confirmButton().disabled).toBe(false);
    expect(confirmButton().textContent).toBe(words.deep.reinforceAmount(1));
    expect(text()).not.toContain(words.deep.armyEnds);
    typeTransfer(1_200);
    expect(text()).toContain(words.deep.armyEnds);
    act(() => labels([words.deep.reinforceAmount(1_200)])[0]!.click());
    expect(document.querySelector("[role=alertdialog]")?.getAttribute("aria-label")).toBe(
      words.deep.reinforceQuestion(1200),
    );
    await act(async () => labels([words.deep.reinforceAmount(1200)])[0]!.click());
    expect(onGuard).toHaveBeenCalledWith(
      1200,
      0,
      expect.objectContaining({ expected_source_ends: true, expected_target_empty: false }),
    );

    const ownPopover = detailsOf('[data-guard-slot][data-side="own"]');
    expect(ownPopover.textContent).toContain(`${formatExact(1_498)} / ${formatExact(9_000)}`);
    expect(ownPopover.textContent).toContain(words.deep.slotShare(65));
    expect(ownPopover.textContent).toContain(expectedTime);
    expect(ownPopover.querySelector(`[data-unit-oath="${oaths.VITRIOL}"]`)?.textContent).toBe(
      `${oathName(oaths.VITRIOL)}${oathEffectDescription(oaths.VITRIOL, { deepLossPerTick: LOSS })}${oathRule(oaths.VITRIOL)}`,
    );
    expect(ownPopover.textContent).toContain(`${words.unitDetails.rows.poison}${vitriolDrain}`);
    expect(ownPopover.textContent).toContain(oathName(oaths.PROTECTION));
    expect(ownPopover.textContent).toContain(words.relic.kinds.Ward);
    expect(ownPopover.textContent).toContain(relicBoostCompactStat("Ward", 1_500));
    act(() => labels([words.deep.withdraw])[0]!.click());
    expect(document.querySelector("[data-deep-transfer='withdraw']")).not.toBeNull();
    expect(tiles()).toHaveLength(1);
    expect(seenIn(document, '[data-guard-slot="0"][data-side="own"] [data-slot-count]')).toBe(formatExact(1_498));
    typeTransfer(500);
    await act(async () => labels([words.deep.withdrawAmount(500)])[0]!.click());
    expect(onWithdraw).toHaveBeenCalledWith(
      500,
      0,
      expect.objectContaining({ expected_source_ends: false, expected_target_empty: false }),
    );

    draw({
      ...fixture,
      order: "alreadyGuarding",
    });
    expect(text()).toContain(words.deep.alreadyGuarding);
    expect(labels([words.deep.reinforceShort, words.deep.guardShort, words.deep.withdraw])).toHaveLength(0);
    expect(tiles().map((tile) => [tile.kind, tile.button])).toEqual([
      ["ally", false],
      ["own", false],
      ["disabled", false],
      ["disabled", false],
    ]);

    const onNewSlot = vi.fn();
    draw({
      ...fixture,
      guard: {
        ...fixture.guard,
        slots: fixture.guard.slots.filter((slot) => slot.side !== "own"),
      },
      order: {
        ...fixture.order,
        reinforce: false,
        troops: { category: "Archer", tier: "T1" },
        guard: { ...deepTransferFixture("guard"), onSend: onNewSlot },
        withdraw: undefined,
      },
    });
    expect(tiles().map((tile) => [tile.kind, tile.button])).toEqual([
      ["ally", false],
      ["add", true],
      ["empty", false],
      ["empty", false],
    ]);
    act(() => document.querySelector<HTMLButtonElement>('[data-empty="add"]')!.click());
    typeTransfer(1_200);
    expect(text()).toContain(words.deep.armyEnds);
    typeTransfer(400);
    await act(async () => labels([words.deep.guardAmount(400)])[0]!.click());
    expect(onNewSlot).toHaveBeenCalledWith(
      400,
      3,
      expect.objectContaining({ expected_source_ends: false, expected_target_empty: true }),
    );
    draw({
      ...fixture,
      guard: {
        ...fixture.guard,
        slots: fixture.guard.slots.filter((slot) => slot.side !== "own"),
        alliesMayGuard: false,
        mayAdd: true,
      },
      order: "noAdjacent",
    });
    expect([...document.querySelectorAll("[data-empty]")].map((tile) => tile.getAttribute("aria-label"))).toEqual(
      Array.from({ length: 3 }, () => `${words.slotEmpty} · ${words.deep.openOwnerSlotTip}`),
    );
  });

  it("moves keyboard focus into Reinforce confirmation and back on Cancel", () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive, one bare guard, Reinforce can be refused"];
    const send = vi.fn();
    draw({ ...fixture, order: { ...fixture.order, guard: { ...fixture.order.guard, onSend: send } } });
    act(() => labels([words.deep.reinforceShort]).at(-1)!.click());
    const range = document.querySelector<HTMLInputElement>('[data-deep-transfer] input[type="range"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        range,
        String(fixture.order.guard.most),
      );
      range.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const label = words.deep.reinforceAmount(fixture.order.guard.most);
    const verb = labels([label])[0]!;
    act(() => verb.focus());
    expect(document.activeElement).toBe(verb);
    pressFocusedEnter();
    const dialog = document.querySelector('[role="alertdialog"]')!;
    const cancel = [...dialog.querySelectorAll("button")].find((item) => item.textContent === words.cancel)!;
    expect(document.activeElement).toBe(cancel);
    pressFocusedEnter();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(labels([label])[0]);
    expect(send).not.toHaveBeenCalled();
  });

  it("repeats the last-guard withdrawal warning before Ends on confirmation", () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive, last guard with Oaths, Withdraw"];
    draw(fixture);
    act(() => labels([words.deep.withdraw])[0]!.click());
    const range = document.querySelector<HTMLInputElement>('[data-deep-transfer] input[type="range"]')!;
    const count = fixture.order.withdraw.most;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(range, String(count));
      range.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => labels([words.deep.withdrawAmount(count)])[0]!.click());
    const asked = seenText(document.querySelector('[role="alertdialog"]')!);
    const warned = asked.indexOf(words.deep.lastSlotEmpties);
    expect(warned).toBeGreaterThan(-1);
    expect(asked.indexOf(words.transferTroops.ends)).toBeGreaterThan(warned);
  });

  it.each([
    { eligible: false, lastGuard: true, lines: [words.deep.bareSlot] },
    { eligible: true, lastGuard: false, lines: [words.deep.bareSlot, words.deep.emptyFirst] },
    {
      eligible: true,
      lastGuard: true,
      lines: [words.deep.bareSlot, words.deep.emptyFirst, words.deep.undefendedBetween],
    },
  ])(
    "gives the bare-slot Reinforce notice (transferable losses: $eligible, last guard: $lastGuard)",
    ({ eligible, lastGuard, lines }) => {
      const fixture = DEEP_SITE_CASES["Hyperstructure archive held by the player and an ally, army beside"];
      const guard = deepTransferFixture("reinforce");
      const view = guard.read(0);
      const loadout = eligible
        ? view.source.loadout
        : { ...emptyTransferLoadout, unused: [{ kind: "StaminaRegen" as const, rank: 2 }] };
      draw({
        ...fixture,
        order: {
          ...fixture.order,
          guard: {
            ...guard,
            read: () => ({
              ...view,
              source: { ...view.source, loadout },
              target: { ...view.target, loadout: emptyTransferLoadout },
              lastGuard,
            }),
          },
        },
      });
      act(() => labels([words.deep.reinforceShort]).at(-1)!.click());
      const range = document.querySelector<HTMLInputElement>('[data-deep-transfer] input[type="range"]')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          range,
          String(view.source.count),
        );
        range.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const textFor = (scope: ParentNode) => seenIn(scope, "[role=status]");
      const expected = lines.join(" ");
      expect(textFor(document.querySelector("[data-deep-transfer]")!)).toBe(expected);
      act(() => labels([words.deep.reinforceAmount(view.source.count)])[0]!.click());
      expect(textFor(document.querySelector("[role=alertdialog]")!)).toBe(expected);
    },
  );

  it.each(["outcome", "source ends", "refused", "unanswered"])("handles a %s Deep transfer send", async (status) => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    const failed = vi.spyOn(toast, "failed").mockReturnValue("failure");
    const warning = vi.spyOn(toast, "warning").mockReturnValue("warning");
    const error =
      status === "outcome"
        ? new ActionNotAppliedError("transfer loadout changed")
        : status === "source ends"
          ? new ActionNotAppliedError("transfer source now ends")
          : status === "refused"
            ? new ActionRefusedError("Wallet declined")
            : new Error("Timed out");
    const send = vi.fn().mockRejectedValue(error);
    draw({ ...fixture, order: { ...fixture.order, guard: { ...guard, onSend: send } } });
    act(() => labels([words.deep.addGuard])[0]!.click());
    await act(async () => labels([words.deep.guardAmount(1)])[0]!.click());
    expect(send).toHaveBeenCalledOnce();
    if (status === "unanswered") {
      expect(document.querySelector("[data-deep-transfer]")).toBeNull();
      expect(warning).toHaveBeenCalledWith(words.deep.transfer.noAnswer);
    } else {
      expect(labels([words.deep.guardAmount(1)])[0]?.disabled).toBe(false);
    }
    expect(text().includes(words.deep.transfer.changed)).toBe(status === "outcome");
    if (status === "source ends") expect(text()).toContain(words.deep.transfer.sourceNowEnds(1));
    if (status === "refused") expect(failed).toHaveBeenCalledWith(error, words.deep.orderFailed);
    else expect(failed).not.toHaveBeenCalled();
    failed.mockRestore();
    warning.mockRestore();
  });

  it.each([false, true])("names a slot ownership refusal with refreshed facts (%s)", async (refreshed) => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    const open = guard.read(3);
    let current = open;
    const send = vi.fn(async () => {
      if (refreshed) current = { ...open, known: false, taken: true, target: { ...open.target, count: 300 } };
      throw new ActionNotAppliedError("slot belongs to another player");
    });
    const failed = vi.spyOn(toast, "failed").mockReturnValue("failure");
    try {
      draw({ ...fixture, order: { ...fixture.order, guard: { ...guard, read: () => current, onSend: send } } });
      act(() => labels([words.deep.addGuard])[0]!.click());
      await act(async () => labels([words.deep.guardAmount(1)])[0]!.click());
      expect(send).toHaveBeenCalledOnce();
      expect(text()).toContain(refreshed ? words.deep.slotTaken : words.deep.transfer.slotNowHeld);
      expect(failed).not.toHaveBeenCalled();
    } finally {
      failed.mockRestore();
    }
  });

  it("refuses a newly held slot before signing and keeps the amount in the picker", async () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    let current = guard.read(3);
    const send = vi.fn();
    draw({ ...fixture, order: { ...fixture.order, guard: { ...guard, read: () => current, onSend: send } } });
    act(() => labels([words.deep.addGuard])[0]!.click());
    const press = labels([words.deep.guardAmount(1)])[0]!;
    current = { ...current, target: { ...current.target, count: 300 } };
    await act(async () => press.click());
    expect(send).not.toHaveBeenCalled();
    expect(text()).toContain(words.deep.transfer.slotNowHeld);
    expect(labels([words.deep.reinforceAmount(1)])[0]?.disabled).toBe(false);
  });

  it.each(["press", "receipt"])("explains a Deep tick taking 100 after 1,150 of 1,200 chosen at %s", async (when) => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    let current = guard.read(3);
    const loseTroops = () => {
      current = { ...current, most: 1100, source: { ...current.source, count: 1100 } };
    };
    const send = vi.fn(async () => {
      loseTroops();
      throw new ActionNotAppliedError("insufficient source troops");
    });
    const props = { ...fixture, order: { ...fixture.order, guard: { ...guard, read: () => current, onSend: send } } };
    draw(props);
    act(() => labels([words.deep.addGuard])[0]!.click());
    const range = document.querySelector<HTMLInputElement>('[data-deep-transfer] input[type="range"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(range, "1150");
      range.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (when === "press") loseTroops();
    await act(async () => labels([words.deep.guardAmount(1150)])[0]!.click());
    expect(text()).toContain(words.deep.transfer.sourceNowEnds(1100));
    expect(send).toHaveBeenCalledTimes(when === "press" ? 0 : 1);
  });

  it("names the slot that emptied while Reinforce confirmation was open", () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held by the player and an ally, army beside"];
    const guard = deepTransferFixture("reinforce");
    let current = guard.read(0);
    const send = vi.fn();
    const props = { ...fixture, order: { ...fixture.order, guard: { ...guard, read: () => current, onSend: send } } };
    draw(props);
    act(() => labels([words.deep.reinforceShort]).at(-1)!.click());
    const range = document.querySelector<HTMLInputElement>('[data-deep-transfer] input[type="range"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        range,
        String(current.source.count),
      );
      range.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => labels([words.deep.reinforceAmount(current.source.count)])[0]!.click());
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    current = { ...current, target: { ...current.target, count: 0, loadout: emptyTransferLoadout } };
    draw(props);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(text()).toContain(words.deep.transfer.slotNowEmpty);
    expect(send).not.toHaveBeenCalled();
  });

  it("explains a disabled Guard while army details are loading", () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    const open = guard.read(3);
    draw({ ...fixture, order: { ...fixture.order, guard: { ...guard, read: () => ({ ...open, known: false }) } } });
    act(() => labels([words.deep.addGuard])[0]!.click());
    expect(text()).toContain(words.transferTroops.waiting);
    expect(labels([words.deep.guardAmount(1)])[0]?.disabled).toBe(true);
  });

  it("leaves only the notice and Cancel when another player takes the picked slot", () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    const send = vi.fn();
    const open = guard.read(3);
    let current = open;
    const props = { ...fixture, order: { ...fixture.order, guard: { ...guard, read: () => current, onSend: send } } };
    draw(props);
    act(() => labels([words.deep.addGuard])[0]!.click());
    current = {
      ...open,
      known: false,
      taken: true,
      target: { ...open.target, count: 300, loadout: open.source.loadout },
    };
    draw(props);
    expect(text()).toContain(words.deep.slotTaken);
    expect(document.querySelector("[data-size-row]")).toBeNull();
    expect(document.querySelector("[data-transfer-loadout]")).toBeNull();
    expect(labels([words.deep.reinforceAmount(1), words.deep.guardAmount(1)])).toHaveLength(0);
    act(() => labels([words.cancel])[0]!.click());
    expect(text()).not.toContain(words.deep.slotTaken);
    expect(send).not.toHaveBeenCalled();
  });

  it("opens the army's panel from the whole Guard activation hint", () => {
    const fixture = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    const guard = deepTransferFixture("guard");
    const onRelics = vi.fn();
    draw({ ...fixture, order: { ...fixture.order, guard: { ...guard, onRelics } } });
    act(() => labels([words.deep.addGuard])[0]!.click());
    const range = document.querySelector<HTMLInputElement>('[data-deep-transfer] input[type="range"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(range, String(guard.most));
      range.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(text()).toContain(words.deep.enters);
    expect(text()).toContain(words.transferTroops.ends);
    act(() => labels([words.relic.title])[0]!.click());
    expect(onRelics).toHaveBeenCalledOnce();
  });

  it("marks an owned site with zero guards as undefended, shows the empty warning, and labels the CTA Add guard", () => {
    draw(DEEP_SITE_CASES["Hyperstructure archive held and undefended"]);
    expect(text()).toContain(words.deep.tag.heart);
    expect(document.querySelector("[data-deep-holder]")?.getAttribute("data-side")).toBe("own");
    expect(seenIn(document, "[data-deep-guards-head]")).toBe(words.deep.guardCount(0, 4) + words.undefended);
    expect(document.querySelector("[data-deep-undefended]")?.textContent).toBe(words.deep.undefendedLine);
    expect(tiles().map((tile) => [tile.kind, tile.button])).toEqual([
      ["add", true],
      ["empty", false],
      ["empty", false],
      ["empty", false],
    ]);
    expect([...document.querySelectorAll("[data-empty]")].map(seenText)).toEqual([
      words.slotAdd,
      words.slotEmpty,
      words.slotEmpty,
      words.slotEmpty,
    ]);
    expect(labels([words.deep.addGuard])).toHaveLength(1);
  });

  it("shows the Vitriol reduction on a guard while the site's rates are unknown", () => {
    draw({ ...DEEP_SITE_CASES["Hyperstructure archive held by the player and an ally, army beside"], rates: null });
    expect(document.querySelector(`[data-unit-details-popover] [data-unit-oath="${oaths.VITRIOL}"]`)?.textContent).toBe(
      `${oathName(oaths.VITRIOL)}${oathEffectDescription(oaths.VITRIOL, {})}${oathRule(oaths.VITRIOL)}`,
    );
  });

  it("shows a rival's guards with muted empty tiles and Attack on the first guard", () => {
    draw(DEEP_SITE_CASES["Altar of banes held by a rival Aspect, attack ready"]);
    expect(tiles().map((tile) => [tile.kind, tile.first, tile.button])).toEqual([
      ["rival", true, false],
      ["rival", false, false],
      ["empty", false, false],
      ["empty", false, false],
    ]);
    expect(seenIn(document, "[data-empty]")).toBe(words.slotEmpty);
    expect(seenIn(document, "[data-deep-guards-head]")).toBe(words.deep.guardCount(2, 4) + words.deep.slotOrder.seize);
    expect(labels([words.deep.attack])).toHaveLength(1);
    expect(document.querySelector("[data-attack-stamina='30']")).not.toBeNull();
  });

  it("stands guards in the order they are fought, before the free places, and marks the first once there are two", () => {
    const full = DEEP_SITE_CASES["Hyperstructure archive, every guard slot full"];
    if (full.guard.kind !== "taken") throw new Error("Every slot of this archive is held");
    const alone = {
      ...full,
      guard: { ...full.guard, slots: full.guard.slots.filter((slot) => slot.ownerName === "Mira") },
    };
    const row = () => tiles().map((tile) => [tile.owner, tile.first]);
    draw(alone);
    expect(row()).toEqual([
      ["Mira", false],
      [undefined, false],
      [undefined, false],
      [undefined, false],
    ]);
    draw(full);
    expect(row()).toEqual([
      ["Arn", true],
      ["Bel", false],
      ["Mira", false],
      ["Kael", false],
    ]);
  });

  it("says what a player of the holder's Aspect needs when no army stands beside or every slot is full", () => {
    draw(DEEP_SITE_CASES["Bane altar held by the player's Aspect, no army beside"]);
    expect(text()).toContain(words.deep.noAdjacent);
    expect(seenIn(document, "[data-empty]")).toBe(words.slotEmpty);
    draw(DEEP_SITE_CASES["Hyperstructure archive, every guard slot full"]);
    expect(text()).toContain(words.deep.slotsFull(4));
    expect(document.querySelector("[data-empty]")).toBeNull();
  });

  it("tells a player of the holder's Aspect that only the owner guards a Mine, its empty tiles muted", () => {
    draw(DEEP_SITE_CASES["Labor mine held by an ally, where only its owner guards"]);
    expect(text()).toContain(words.deep.ownerOnly);
    expect([...document.querySelectorAll("[data-empty]")].map((tile) => tile.getAttribute("aria-label"))).toEqual(
      Array.from({ length: 3 }, () => `${words.slotEmpty} · ${words.deep.ownerOnly}`),
    );
    expect(labels([words.deep.guardShort])).toHaveLength(0);
  });

  it("offers Take on a held site with no guard to a rival beside it, without telling the rival to place a guard", () => {
    const onAct = vi.fn();
    const undefended = DEEP_SITE_CASES["Hyperstructure archive held and undefended"];
    draw({
      ...undefended,
      guard: { ...undefended.guard, side: "rival" },
      order: { kind: "attack", verb: "take", stamina: 30, onAct },
    });
    expect(document.querySelector("[data-deep-undefended]")).toBeNull();
    act(() => labels([words.deep.take])[0]!.click());
    expect(onAct).toHaveBeenCalledTimes(1);
  });

  it("holds Attack disabled and says why when the stamina is short", () => {
    draw(DEEP_SITE_CASES["Labor mine, its beast, army short of stamina"]);
    expect(labels([words.deep.attack])[0]!.disabled).toBe(true);
    expect(text()).toContain("Needs 30 stamina, holds 12");
  });

  it("offers Move with its cost when the army is away, and shows the Boon bar's minutes beside its rate", () => {
    const onMove = vi.fn();
    draw({
      ...DEEP_SITE_CASES["Bane altar, its beast, army away"],
      order: { kind: "move", prices: [{ of: "stamina", amount: 30 }], onMove },
    });
    expect(document.querySelector("[data-rate='bar']")?.textContent).toContain(
      words.deep.bar(48, DEEP_RULES.altar_threshold),
    );
    act(() => labels(["Move"])[0]!.click());
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("faces the rival's first guard in the fight, named by its owner, with combat marks on both sides", () => {
    draw(DEEP_SITE_CASES["Altar of banes, the rival guard's fight forecast"]);
    const sides = [...document.querySelectorAll("[data-fight-side]")];
    expect(sides).toHaveLength(2);
    expect(sides[0]!.getAttribute("aria-label")?.startsWith(`${words.army} 12,400 → 11,850`)).toBe(true);
    expect(sides[1]!.getAttribute("aria-label")).toContain("Vex 1,200 → 0");
    expect(sides[0]!.querySelector(`[aria-label="${words.combatMark.bow}"]`)).not.toBeNull();
    expect(sides[1]!.querySelector(`[aria-label="${words.combatMark.blade}"]`)).not.toBeNull();
    expect(sides[1]!.querySelector(`[aria-label="${aspectName(1)}"]`)).not.toBeNull();
  });

  it("shows the beast in its fight alone, with Melee or Ranged marks on both portraits", () => {
    draw(DEEP_SITE_CASES["Hyperstructure archive, the beast's fight forecast"]);
    const ours = document.querySelector("[data-fight-side='ours']")!;
    const theirs = document.querySelector("[data-fight-side='theirs']")!;
    expect(ours.querySelector(`[aria-label="${words.combatMark.blade}"]`)).not.toBeNull();
    expect(theirs.querySelector(`[aria-label="${words.combatMark.blade}"]`)).not.toBeNull();
    expect(theirs.textContent).toContain("Defeated");
    expect(document.querySelector("[data-deep-beast]")).toBeNull();
  });

  it("tells each guard's Oaths and active relics in its tile's details", () => {
    draw(DEEP_SITE_CASES["Altar of banes held by a rival Aspect, attack ready"]);
    const details = detailsOf('[data-guard-slot="1"]').textContent;
    expect(details).toContain(words.combatMark.blade);
    expect(details).toContain(oathName(oaths.POWER));
    expect(details).toContain(oathName(oaths.GIANTS));
    expect(details).toContain(words.relic.kinds.Blade);
    expect(details).toContain(relicBoostCompactStat("Blade", 2_000));

    const plain = detailsOf('[data-guard-slot="0"]').textContent;
    expect(plain).toContain(words.unitDetails.noOaths);
    expect(plain).toContain(words.unitDetails.noRelics);
  });
});
