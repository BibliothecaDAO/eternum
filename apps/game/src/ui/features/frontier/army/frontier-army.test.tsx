// @vitest-environment jsdom
// @vitest-environment jsdom
import { words } from "@/ui/design-system/kit/words";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { sharedWords, formatCount } from "@bibliothecadao/types";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { DockArmy } from "../hud/dock-armies";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const sliceRules = { ...release.definition.rules, game_id: 1 };

const game = vi.hoisted(() => ({
  spendPoint: vi.fn(() => Promise.resolve({ transaction_hash: "0x7" })),
  chooseOath: vi.fn(() => Promise.resolve({ transaction_hash: "0x8" })),
  rerollOath: vi.fn(() => Promise.resolve({ transaction_hash: "0x9" })),
  fragments: null as number | null,
  refillsHeld: 0,
  ethereal: undefined as number | undefined,
  staminaKnown: true,
  select: vi.fn(),
  signer: { address: "0x111" },
  progress: {
    game_id: 1,
    explorer_id: 12n,
    logistics: 0,
    oath_slots: 1,
    oaths: 0,
    oath_pick: 0,
  },
  rules: {
    common_xp: 75,
    game_id: 1,
    reveal_xp: 2,
    reveal_xp_per_depth: 1,
    uncommon_xp: 200,
    rare_xp: 400,
    epic_xp: 800,
    legendary_xp: 1500,
    building_config: { base_cost_percent_increase: 10_000 },
  },
  researchRules: {
    first_essence: [1n, 2n, 4n, 8n],
    rows: [{ row: 4, opens_at: 1, last_level: 2, ladder: false }],
  },
}));
const troopsFact: Pick<DockArmy["troopsFact"], "category"> = { category: "Knight" };
const army = {
  explorerId: 12,
  number: 1,
  label: "Army 1",
  art: "knight-t1",
  troops: 1_500,
  troopsFact,
  stamina: { current: 4, max: 120 },
  nextRefill: 116,
  secondsToFull: 232,
};

vi.mock("@/hooks/context/game-context", () => ({
  useGame: () => ({
    setup: {
      store: {
        get: (model: string) =>
          model === "ArmyProgress"
            ? game.progress
            : model === "ResearchRules"
              ? game.researchRules
              : model === "ExplorerTroops"
                ? undefined
                : game.rules,
        requireOrAbsent: () => ({ known: { level: 0 } }),
        require: (model: string) =>
          model === "SliceRules"
            ? { troop_stamina_config: { stamina_explore_stamina_cost: 20, stamina_attack_req: 30 } }
            : game.rules,
      },
      systemCalls: { spend_skill_point: game.spendPoint, choose_oath: game.chooseOath, reroll_oath: game.rerollOath },
    },
    account: { account: game.signer },
  }),
}));
vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<unknown>) => (await sent, "0x7"),
}));
vi.mock("@/hooks/helpers/use-native-facts", () => {
  const held: Record<string, unknown> = {
    ArmyProgress: game.progress,
    ResearchRules: game.researchRules,
    get SliceRules() {
      return sliceRules;
    },
  };
  const store = {
    get: (model: string) => held[model],
    requireOrAbsent: () => ({ known: { level: 0 } }),
  };
  return {
    useNativeRevision: () => 0,
    useOptionalNativeSelection: (_models: unknown, _read: unknown, fallback: unknown) => fallback,
    useNativeFacts: () => ({ store }),
    useNativeSelection: (_models: unknown, select: (facts: typeof store) => unknown) => select(store),
  };
});
vi.mock("@/hooks/helpers/use-navigate", () => ({ useSelectArmyOnMap: () => game.select }));
vi.mock("@/hooks/store/use-account-store", () => ({
  useAccountStore: (pick: (state: unknown) => unknown) => pick({ account: { address: "0x111" } }),
}));
vi.mock("@/hooks/helpers/use-compact-hud", async (original) => ({
  ...(await original<typeof import("@/hooks/helpers/use-compact-hud")>()),
  useHudLayout: () => "desktop",
}));
vi.mock("@/utils/can-issue-orders", () => ({ canIssueOrders: () => true }));
vi.mock("../deploy/use-deploy-plan", () => ({ useDeployPlan: () => ({ open: [] }), useOpenSlots: () => [] }));
vi.mock("../sites/well-refill", () => ({ useWellRefill: (_id: number, ratio: number) => ({ shown: ratio }) }));
vi.mock("../hud/dock-armies", () => ({
  useDockArmies: () => [
    { ...army, ethereal: game.ethereal, ...(game.staminaKnown ? {} : { stamina: undefined, nextRefill: undefined }) },
  ],
}));
vi.mock("../value/fragments", () => ({
  useFragmentsHeld: () => game.fragments,
  useFragmentsSold: () => game.fragments !== null,
  useFragmentCommandEnabled: () => game.fragments !== null,
}));
vi.mock("../value/shop-items", () => ({
  useAccountItemCount: (kind: string) => (kind === "StaminaRefill" ? game.refillsHeld : 0),
}));
// The army stands away from its spire: its panel has no Spire (spire-card.test.tsx plays the spire).
vi.mock("../spire-card", () => ({ useArmySpireStatus: () => null }));

const { FrontierArmy } = await import("./frontier-army");
const { ShopOpener } = await import("../shop/shop-sheet");
const { ArmyDock } = await import("../hud/army-dock");

let host: HTMLDivElement;
let root: Root;

const selectArmy = (selectedEntityId: number | null) =>
  useUIStore.setState((state) => ({ entityActions: { ...state.entityActions, selectedEntityId } }));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.clearAllMocks();
  game.fragments = null;
  game.refillsHeld = 0;
  game.staminaKnown = true;
  game.ethereal = undefined;
  Object.assign(game.progress, { oath_slots: 1, oaths: 0, oath_pick: 0 });
  selectArmy(null);
  army.troopsFact = { category: "Knight" };
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (text: RegExp) => [...host.querySelectorAll("button")].find((each) => text.test(each.textContent ?? ""));

it("opens the army's panel from its row on a desktop, through its existing selection callback", () => {
  const onOpenArmy = vi.fn();
  const realm = { owner: "0x111", base: { troop_max_explorer_count: 3 } };
  act(() => root.render(<ArmyDock realm={realm as never} armies={[army as never]} onOpenArmy={onOpenArmy} />));
  act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Army 1"]')!.click());
  // The HUD's pick selects and opens it (useArmyPanelOpens): the row takes that one way, no selection of its own.
  expect(onOpenArmy).toHaveBeenCalledOnce();
  expect(onOpenArmy).toHaveBeenCalledWith(12);
  expect(game.select).not.toHaveBeenCalled();
});

it("keeps Delete as a trash at the foot's bottom right, asking before it deletes, and offers no Reinforce", () => {
  selectArmy(12);
  act(() => root.render(<FrontierArmy realm={{ game_id: 1 } as never} onClose={vi.fn()} />));
  const trash = host.querySelector<HTMLButtonElement>('.ui-window__foot button[aria-label="Delete"]');
  expect(trash?.nextElementSibling).toBeNull();
  expect(host.querySelector('.ui-frame__head button[aria-label="Delete"]')).toBeNull();
  expect(trash?.dataset.kind).toBe("danger");
  expect(button(/Reinforce/)).toBeUndefined();
  expect(host.querySelector('[role="alertdialog"]')).toBeNull();
  act(() => trash!.click());
  expect(host.querySelector('.ui-frame__body [role="alertdialog"]')?.textContent).toContain(words.armyManagement.loss);
});

it("spells what each sworn Oath grants in the panel, no hover needed", async () => {
  const { nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  selectArmy(12);
  game.progress.oath_slots = 2;
  game.progress.oaths = (1 << (oaths.POWER - 1)) | (1 << (oaths.GIANTS - 1));
  act(() => root.render(<FrontierArmy realm={{ game_id: 1 } as never} onClose={vi.fn()} />));
  const rows = [...host.querySelectorAll("[data-oath-effects] li")].map((row) =>
    [...row.children].map((part) => part.textContent),
  );
  expect(rows).toEqual([
    ["Giants", `-${oaths.GIANTS_REDUCTION_PERCENT}%`, words.pickEffect.battleDamageTaken],
    ["Power", `+${oaths.POWER_DAMAGE_PERCENT}%`, words.pickEffect.battleDamageDealt],
  ]);
});

vi.mock("../relics/army-relic-slots", () => ({ ArmyRelicSlots: () => null }));
vi.mock("../relics/army-fill-relics", () => ({ ArmyFillRelics: () => <span data-held-item="FillRelics" /> }));

it("shows the army's own Oath slots, the ones no army holds yet locked", () => {
  selectArmy(12);
  game.progress.oath_slots = 2;
  act(() => root.render(<FrontierArmy realm={{ game_id: 1 } as never} onClose={vi.fn()} />));
  const sockets = () => host.querySelector("[data-oath-slots]")!;
  expect(sockets().getAttribute("aria-label")).toBe("2 Oath slots");
  expect(sockets().querySelectorAll("[data-open]")).toHaveLength(2);
  expect(sockets().querySelectorAll("[data-locked]")).toHaveLength(1);
  game.progress.oath_slots = 3;
  act(() => root.render(<FrontierArmy realm={{ game_id: 1 } as never} onClose={vi.fn()} />));
  expect(sockets().getAttribute("aria-label")).toBe("3 Oath slots");
  expect(sockets().querySelectorAll("[data-locked]")).toHaveLength(0);
});

it("keeps Oath sockets on their own body row above the footer, Refill in the stamina header at ×0 when none are held, and Fill Relics in the footer", () => {
  selectArmy(12);
  game.fragments = 0;
  game.refillsHeld = 0;
  game.progress.oath_slots = 3;
  const panel = () => (
    <ShopOpener.Provider value={vi.fn()}>
      <FrontierArmy realm={{ game_id: 1 } as never} onClose={vi.fn()} />
    </ShopOpener.Provider>
  );
  act(() => root.render(panel()));
  expect(host.querySelector(".ui-frame__body > [data-oath-slots]")).not.toBeNull();
  expect(host.querySelector(".ui-window__foot [data-oath-slots]")).toBeNull();
  expect(host.querySelector(".ui-window__foot .ui-actions__note")?.childNodes).toHaveLength(0);
  expect(host.querySelector("[data-held-item=StaminaRefill][data-held-item-press=use]")).toBeNull();
  expect(
    host.querySelector('[data-army-step="stats"] [data-held-item=StaminaRefill][data-held-item-press=shop]')
      ?.textContent,
  ).toBe(words.shop.itemShort("StaminaRefill", 0));
  expect(host.querySelector('[data-army-step="stats"] [data-next-refill]')?.textContent).toBe(
    words.shop.nextRefill(army.nextRefill, army.stamina.max),
  );
  expect(host.querySelector("footer [data-held-item=FillRelics]")).not.toBeNull();
  expect(host.querySelector("footer [data-held-item=StaminaRefill]")).toBeNull();

  game.refillsHeld = 4;
  act(() => root.render(panel()));
  expect(
    host.querySelector('[data-army-step="stats"] [data-held-item=StaminaRefill][data-held-item-press=use]')
      ?.textContent,
  ).toBe(words.shop.itemShort("StaminaRefill", 4));
  expect(host.querySelector("footer [data-held-item=StaminaRefill]")).toBeNull();
  expect(host.querySelector("[data-held-item=StaminaRefill][data-held-item-press=shop]")).toBeNull();
});

it("draws each offered Oath with its Order crest, effect line and the army's slot in the head, without job colours", async () => {
  const { FrontierOathPick } = await import("./oath-pick");
  const { nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  selectArmy(12);
  game.progress.oath_slots = 2;
  game.progress.oaths = 1 << (oaths.GIANTS - 1);
  game.progress.oath_pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  act(() => root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />));
  const cards = [...host.querySelectorAll<HTMLElement>("[data-oath-id]")];
  expect(cards).toHaveLength(3);
  expect(cards.map((card) => Number(card.dataset.oathId))).toEqual([oaths.POWER, oaths.FOX, oaths.RAGE]);
  expect(cards.every((card) => !("oathJob" in card.dataset))).toBe(true);
  expect(cards.every((card) => card.querySelector("img, svg") !== null)).toBe(true);
  expect(host.querySelector(".oath-pick__title span")?.textContent).toBe("Slot 2 of 2 · 1,500 Knights");
});

it("opens the earned pick once its army is picked and keeps it through Escape and outside presses", async () => {
  const { FrontierOathPick } = await import("./oath-pick");
  const { nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  game.progress.oath_slots = 1;
  game.progress.oaths = 0;
  game.progress.oath_pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  selectArmy(null);
  act(() => root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />));
  expect(host.querySelector("[data-oath-pick]")).toBeNull();
  act(() => selectArmy(12));
  expect(host.querySelectorAll("[data-oath-id]")).toHaveLength(3);
  expect(host.querySelector('button[aria-label="Close"]')).toBeNull();
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    host.querySelector<HTMLElement>(".ui-modal")!.click();
  });
  expect(host.querySelector("[data-oath-pick]")).not.toBeNull();
  expect(host.querySelector<HTMLElement>("[data-oath-discard]")?.textContent).toBe(words.oathPick.discard);
  act(() => {
    game.progress.oath_pick = 0;
    root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />);
  });
  expect(host.querySelector("[data-oath-pick]")).toBeNull();
});

it("opens an earned pick before the army's stamina is known, with cards and Discard immediately answerable", async () => {
  const { FrontierOathPick } = await import("./oath-pick");
  const { nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  selectArmy(12);
  game.staminaKnown = false;
  game.progress.oath_slots = 1;
  game.progress.oaths = 0;
  game.progress.oath_pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  act(() => root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />));
  expect(host.querySelectorAll("[data-oath-id]")).toHaveLength(3);
  const discard = host.querySelector<HTMLButtonElement>("[data-oath-discard]")!;
  expect(discard.textContent).toBe(words.oathPick.discard);
  expect(discard.disabled).toBe(false);
  expect(discard.querySelector("img")).toBeNull();
  await act(async () => discard.click());
  expect(game.chooseOath).toHaveBeenCalledWith({
    signer: game.signer,
    explorerId: army.explorerId,
    expectedPick: game.progress.oath_pick,
    oath: null,
    replace: null,
  });
  await act(async () => host.querySelector<HTMLButtonElement>(`[data-oath-id="${oaths.FOX}"]`)!.click());
  await act(async () => host.querySelector<HTMLButtonElement>("[data-oath-swear]")!.click());
  expect(game.chooseOath).toHaveBeenCalledWith({
    signer: game.signer,
    explorerId: army.explorerId,
    expectedPick: game.progress.oath_pick,
    oath: oaths.FOX,
    replace: null,
  });
});

it("redraws the card at its place for its Fragments, once a pick, never short of Fragments or in the Deep", async () => {
  const { FrontierOathPick } = await import("./oath-pick");
  const { nativeFragmentConstants, nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  const price = nativeFragmentConstants.ITEM_PRICE_OATH_REROLL;
  const offer = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  const redraws = () => [...host.querySelectorAll<HTMLButtonElement>("[data-reroll-oath]")];
  const show = (pick: number, fragments: number | null, ethereal: number | undefined) => {
    game.progress.oath_pick = pick;
    game.fragments = fragments;
    game.ethereal = ethereal;
    act(() => root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />));
  };
  selectArmy(12);
  game.staminaKnown = true;
  game.progress.oath_slots = 1;
  game.progress.oaths = 0;
  show(offer, price, undefined);
  expect(redraws().map((redraw) => [redraw.dataset.rerollOath, redraw.disabled])).toEqual([
    ["0", false],
    ["1", false],
    ["2", false],
  ]);
  const rageRedraw = redraws()[2]!;
  expect(rageRedraw.getAttribute("aria-label")).toBe(
    words.oathPick.rerollFor("Rage", formatCount(price, sharedWords.fragments)),
  );
  await act(async () => redraws()[2]!.click());
  expect(game.rerollOath).not.toHaveBeenCalled();
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[role="alertdialog"] footer button:last-child')!.click(),
  );
  expect(game.rerollOath).toHaveBeenCalledWith({
    signer: game.signer,
    explorerId: army.explorerId,
    expectedPick: offer,
    index: 2,
  });
  show(offer + oaths.REROLLED, price, undefined);
  expect(redraws()).toHaveLength(0);
  show(offer + (oaths.REROLLED << 3), price, undefined);
  expect(redraws().map((redraw) => [redraw.dataset.rerollOath, redraw.disabled])).toEqual([
    ["0", false],
    ["1", false],
  ]);
  show(offer + (oaths.REROLLED << 1) + (oaths.REROLLED << 2) + (oaths.REROLLED << 3), price, undefined);
  expect(redraws()).toHaveLength(0);
  show(offer, price - 1, undefined);
  expect(redraws().map((redraw) => redraw.disabled)).toEqual([true, true, true]);
  show(offer, null, undefined);
  expect(redraws()).toHaveLength(0);
  const { DEEP_DEPTH } = await import("@bibliothecadao/eternum");
  show(offer, price, DEEP_DEPTH);
  expect(redraws()).toHaveLength(0);
});
