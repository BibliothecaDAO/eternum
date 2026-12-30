import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FragmentSpendCommand, GameClient } from "@bibliothecadao/eternum";
import {
  type GameClientSetup,
  type NativeFactStore,
  nativeOathConstants as oaths,
  nativeRuleConstants,
} from "@bibliothecadao/eternum/game-client";
import { formatShortDuration, sharedWords, TroopType } from "@bibliothecadao/types";

import { GameProvider } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { drawFramePlaceInTestPage } from "@/testing/game-interface";
import { nonEmpty } from "@/testing/non-empty";
import { screen } from "@/testing/screen";
import { seenText } from "@/testing/frontier/drawn-sheet";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { RELIC_KINDS } from "@/ui/design-system/domain-icon-meaning";
import { useIsSheetOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";

import { readPickEffectBase } from "../pick-effect-text";
import { relicDuration, relicName, relicSeconds } from "../relics/relic-catalog";
import { ShopOpener } from "../shop/shop-opener";
import { FrontierArmy } from "./frontier-army";
import { oathName, oathStatBadge } from "./oath-details";
import { transferArmies } from "./transfer-fixture";

const PLAYER = "0x111";
const ARMY = 201;

let page: HTMLDivElement;
let root: Root;
let drawn: ReturnType<typeof drawFramePlaceInTestPage>;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  drawn = drawFramePlaceInTestPage("sheet", { phone: true });
  installActiveGameClient({
    waitForAction: async () => ({ status: "SUCCEEDED" }),
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
  } as unknown as GameClient);
  useUIStore.setState((ui) => ({
    isSpectating: false,
    entityActions: { ...ui.entityActions, selectedEntityId: ARMY },
  }));
});

afterEach(() => {
  act(() => root.unmount());
  drawn.close();
  page.remove();
  vi.unstubAllGlobals();
  disposeGameSyncSession();
  useUIStore.setState((ui) => ({ entityActions: { ...ui.entityActions, selectedEntityId: null } }));
});

const rewrite = (store: NativeFactStore, model: "ArmyProgress", changed: object) => {
  const row = store.require(model, { game_id: 1, explorer_id: ARMY });
  store.applyFacts([
    { model, key: store.wireKeyOf(model, row)!, value: { ...row, explorer_id: String(ARMY), ...changed } },
  ] as never);
};

const carrying = (store: NativeFactStore, relics: object) =>
  store.applyFacts([
    {
      model: "ArmyRelics",
      key: "0xa1",
      value: {
        game_id: 1,
        explorer_id: ARMY,
        blade: 0,
        ward: 0,
        plunder: 0,
        stamina_regen: 0,
        antidote: 0,
        ...relics,
      },
    },
  ] as never);

const holding = (store: NativeFactStore, item: "StaminaRefill" | "FillRelics", count: number) =>
  store.applyFacts([
    ...sellingFragments(store),
    {
      model: "AccountItem",
      key: item === "StaminaRefill" ? "0x17e0" : "0x17e2",
      value: { game_id: 1, account: PLAYER, item_kind: item, count },
    },
  ] as never);

const open = (store: NativeFactStore, signedIn = true) => {
  const sent = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
  const calls = { explorer_delete: vi.fn(sent), use_item: vi.fn(sent), apply_relic: vi.fn(sent) };
  const openShop = vi.fn();
  const close = vi.fn();
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  act(() =>
    root.render(
      <ShopOpener.Provider value={openShop}>
        <GameProvider
          value={{ store, systemCalls: calls } as unknown as GameClientSetup}
          account={(signedIn ? { address: PLAYER, account: { address: PLAYER } } : { account: null }) as never}
        >
          <FrontierArmy realm={realm} onClose={close} />
        </GameProvider>
      </ShopOpener.Provider>,
    ),
  );
  return { ...calls, openShop, close };
};

const find = <T extends HTMLElement = HTMLElement>(selector: string) => drawn.surface.querySelector<T>(selector);
const all = (selector: string) => [...drawn.surface.querySelectorAll<HTMLElement>(selector)];
const button = (name: string, within = drawn.surface) =>
  [...within.querySelectorAll("button")].find(
    (each) => each.getAttribute("aria-label") === name || each.textContent === name,
  );
const press = (each: HTMLElement | null | undefined) => act(async () => each!.click());
const item = (kind: "StaminaRefill" | "FillRelics", does: "use" | "shop") =>
  find<HTMLButtonElement>(`[data-held-item=${kind}][data-held-item-press=${does}]`);

describe("the player's own army panel", () => {
  it("stands in the match's frame under the army's name, and its cross closes it", async () => {
    const { close } = open(transferArmies());
    expect(find("[data-kit-sheet]")?.getAttribute("aria-label")).toBe("600 Knights");
    expect(find("[data-stamina-line] [role=meter]")?.getAttribute("aria-label")).toBe(words.stamina);
    await press(button(words.close));
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([
    ["stands beside the map on a computer, whose words stay", true],
    ["covers the map's words on a phone", false],
  ])("%s", (_, desktop) => {
    screen(desktop);
    open(transferArmies());
    expect(find("[data-kit-sheet]")).not.toBeNull();
    const map = createRoot(document.createElement("div"));
    let keepsItsWords: boolean | undefined;
    const MapWords = () => {
      keepsItsWords = !useIsSheetOpen();
      return null;
    };
    act(() => map.render(<MapWords />));
    expect(keepsItsWords).toBe(desktop);
    act(() => map.unmount());
  });

  it("opens unit details beside the troop count", async () => {
    open(transferArmies());
    const name = sharedWords.frontierTroopNames[TroopType.Knight].other;
    const strength = button(words.unitDetails.inspectLabel(name));
    expect(strength?.closest('[data-army-step="stats"]')).toBe(find('[data-army-step="stats"]'));
    await press(strength);
    const details = find("[data-unit-details-popover]");
    expect(details?.textContent).toContain(words.unitDetails.rows.strength);
    expect(details?.textContent).toContain("600");
  });

  it("asks what a delete loses, keeps the army on Cancel, and closes once the delete is sent", async () => {
    const { explorer_delete, close } = open(transferArmies());
    await press(button(words.armyManagement.remove));
    expect(find("[role=alertdialog]")?.textContent).toContain(words.armyManagement.loss);
    await press(button(words.cancel, find("[role=alertdialog]")!));
    expect(find("[role=alertdialog]")).toBeNull();
    expect(explorer_delete).not.toHaveBeenCalled();

    await press(button(words.armyManagement.remove));
    await press(button(words.armyManagement.remove, find("[role=alertdialog]")!));
    expect(explorer_delete).toHaveBeenCalledOnce();
    expect(explorer_delete.mock.calls[0]![0]).toMatchObject({ explorer_id: ARMY });
    expect(close).toHaveBeenCalledOnce();
  });

  it("offers no delete to a spectator", () => {
    useUIStore.setState({ isSpectating: true });
    open(transferArmies());
    expect(find("[data-kit-sheet]")?.getAttribute("aria-label")).toBe("600 Knights");
    expect(button(words.armyManagement.remove)).toBeUndefined();
  });
});

describe("the panel's stamina", () => {
  it("uses one held Refill in a tap and says on it what it adds", async () => {
    const store = transferArmies();
    holding(store, "StaminaRefill", 3);
    const { use_item } = open(store);
    const refill = item("StaminaRefill", "use");
    const meter = find("[role=meter]")!;
    const room = Number(meter.getAttribute("aria-valuemax")) - Number(meter.getAttribute("aria-valuenow"));
    expect(refill?.textContent).toBe(`${words.shop.itemShort("StaminaRefill", 3)} ${words.shop.refillGives(room)}`);
    await press(refill);
    expect(use_item).toHaveBeenCalledOnce();
    expect(use_item.mock.calls[0]![0]).toMatchObject({ itemKind: "StaminaRefill", explorerId: ARMY });
  });

  it("opens the shop when none is held", async () => {
    const store = transferArmies();
    holding(store, "StaminaRefill", 0);
    const { use_item, openShop } = open(store);
    await press(item("StaminaRefill", "shop"));
    expect(openShop).toHaveBeenCalledOnce();
    expect(use_item).not.toHaveBeenCalled();
  });

  it.each<[string, boolean | readonly FragmentSpendCommand[], boolean]>([
    ["the game lets no item be used", ["BuySeal"], true],
    ["the account is not known yet", true, false],
  ])("offers no Refill while %s", (_, selling, signedIn) => {
    const store = transferArmies();
    holding(store, "StaminaRefill", 2);
    store.applyFacts(sellingFragments(store, selling) as never);
    open(store, signedIn);
    expect(find("[data-kit-sheet]")).not.toBeNull();
    expect(find("[data-held-item=StaminaRefill]")).toBeNull();
  });
});

describe("the panel's Oaths", () => {
  it("draws every slot, spells what each Oath grants, and says how an open one is earned", async () => {
    const store = transferArmies();
    rewrite(store, "ArmyProgress", {
      oath_slots: 3,
      oaths: (1 << (oaths.DETECTION - 1)) | (1 << (oaths.POWER - 1)),
    });
    open(store);
    expect(find("[data-oath-slots]")?.getAttribute("aria-label")).toBe(words.researchTree.oathSlots(3));
    expect(all("[data-oath-slots] [data-filled]").map((each) => each.getAttribute("aria-label"))).toEqual([
      oathName(oaths.DETECTION),
      oathName(oaths.POWER),
    ]);
    const base = readPickEffectBase(store, 1);
    const spelled = [oaths.DETECTION, oaths.POWER].map((oath) => {
      const { hero, unit } = oathStatBadge(oath, base);
      return `${oathName(oath)}${hero}${unit}`;
    });
    expect(all("[data-oath-slots] [data-filled]").map(seenText)).toEqual(spelled);
    expect(all("[data-oath-slots] [data-open]")).toHaveLength(1);

    expect(find("[role=status]")).toBeNull();
    await press(button(words.armyInspect.openOathSlot));
    expect(find("[role=status]")?.textContent).toBe(words.researchTree.oathEarn);
  });
});

describe("the panel's relics", () => {
  it("shows what runs, what is carried for how long, and what is empty", () => {
    const store = transferArmies();
    carrying(store, { blade: 2, antidote: 3 });
    store.applyFacts([
      {
        model: "ArmyRelicEffect",
        key: "0xa2",
        value: { game_id: 1, explorer_id: ARMY, kind: "Ward", rank: 3, expires_at: 100_000 },
      },
    ] as never);
    open(store);
    const rules = store.require("SliceRules", { game_id: 1 });
    expect(find("[data-relic-tray]")).toBeNull();
    expect(all("[data-relic-slot]").map((each) => each.dataset.relicSlot)).toEqual(RELIC_KINDS);
    expect(find("[data-relic-slot=Ward]")?.dataset.active).toBe("true");
    expect(find("[data-relic-slot=StaminaRegen]")?.dataset.empty).toBe("true");
    expect(find("[data-relic-slot=Blade]")?.textContent).toContain(
      formatShortDuration(relicSeconds({ kind: "Blade", rank: 2 }, rules)),
    );
  });

  it("activates the relic picked and tells every tier of it", async () => {
    const store = transferArmies();
    carrying(store, { blade: 2, stamina_regen: 1 });
    const { apply_relic } = open(store);
    await press(find("[data-relic-slot=StaminaRegen]"));
    await press(button(words.relic.tierInfoLabel(words.relic.kinds.StaminaRegen)));
    const ladder = find("[data-relic-ladder=StaminaRegen]")!;
    const rules = store.require("SliceRules", { game_id: 1 });
    expect(ladder.textContent).toContain(words.relic.mergeHint);
    const ranks = Array.from({ length: nativeRuleConstants.ATTRIBUTE_CAP }, (_, index) => index + 1);
    for (const rank of nonEmpty(ranks))
      expect(ladder.textContent).toContain(relicDuration({ kind: "StaminaRegen", rank }, rules));
    await press(button(`${words.relic.switchOn} ${relicName({ kind: "StaminaRegen", rank: 1 })}`));
    expect(apply_relic).toHaveBeenCalledOnce();
    expect(apply_relic.mock.calls[0]![0]).toMatchObject({ entity_id: ARMY, kind: "StaminaRegen", expected_rank: 1 });
  });

  it("opens and closes an empty slot's hint", async () => {
    const store = transferArmies();
    carrying(store, {});
    open(store);
    expect(find("[data-relic-tray]")).toBeNull();
    await press(find("[data-relic-slot=Blade]"));
    expect(find("[data-relic-tray=Blade]")?.textContent).toContain(words.relic.mergeHint);
    await press(find("[data-relic-slot=Blade]"));
    expect(find("[data-relic-tray]")).toBeNull();
  });

  it("fills the slots with one held chest, or opens the shop with none", async () => {
    const store = transferArmies();
    carrying(store, {});
    holding(store, "FillRelics", 2);
    const { use_item } = open(store);
    await press(item("FillRelics", "use"));
    expect(use_item.mock.calls[0]![0]).toMatchObject({ itemKind: "FillRelics", explorerId: ARMY });

    act(() => holding(store, "FillRelics", 0));
    const { openShop } = open(store);
    await press(item("FillRelics", "shop"));
    expect(openShop).toHaveBeenCalledOnce();
  });
});
