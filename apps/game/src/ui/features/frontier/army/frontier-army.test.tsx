// @vitest-environment jsdom
// @vitest-environment jsdom
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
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

const { ArmyDock } = await import("../hud/army-dock");

let host: HTMLDivElement;
let root: Root;

const selectArmy = (selectedEntityId: number | null) =>
  useUIStore.setState((state) => ({ entityActions: { ...state.entityActions, selectedEntityId } }));

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  standGameInterfaceInTestPage();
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

it("draws each offered Oath with its Order crest, effect line and the army's slot in the head, without job colours", async () => {
  const { FrontierOathPick } = await import("./oath-pick");
  const { nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  selectArmy(12);
  game.progress.oath_slots = 2;
  game.progress.oaths = 1 << (oaths.GIANTS - 1);
  game.progress.oath_pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  act(() => root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />));
  const cards = [...document.querySelectorAll<HTMLElement>("[data-oath-id]")];
  expect(cards).toHaveLength(3);
  expect(cards.map((card) => Number(card.dataset.oathId))).toEqual([oaths.POWER, oaths.FOX, oaths.RAGE]);
  expect(cards.every((card) => !("oathJob" in card.dataset))).toBe(true);
  expect(document.querySelector("[data-oath-pick]")?.textContent).toContain("Slot 2 of 2 · 1,500 Knights");
});

it("reopens the waiting pick after Escape when the player returns to the army", async () => {
  const { FrontierOathPick } = await import("./oath-pick");
  const { nativeOathConstants: oaths } = await import("@bibliothecadao/eternum/game-client");
  game.progress.oath_slots = 1;
  game.progress.oaths = 0;
  game.progress.oath_pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  selectArmy(null);
  act(() => root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />));
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
  act(() => selectArmy(12));
  expect(document.querySelectorAll("[data-oath-id]")).toHaveLength(3);
  expect(document.querySelector(`[data-oath-pick] button[aria-label="${words.close}"]`)).not.toBeNull();
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
  expect(game.chooseOath).not.toHaveBeenCalled();
  act(() => selectArmy(12));
  expect(document.querySelectorAll("[data-oath-id]")).toHaveLength(3);
  expect(document.querySelector<HTMLElement>("[data-oath-discard]")?.textContent).toBe(words.oathPick.discard);
  act(() => {
    game.progress.oath_pick = 0;
    root.render(<FrontierOathPick realm={{ game_id: 1 } as never} />);
  });
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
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
  expect(document.querySelectorAll("[data-oath-id]")).toHaveLength(3);
  const discard = document.querySelector<HTMLButtonElement>("[data-oath-discard] button")!;
  expect(discard.textContent).toBe(words.oathPick.discard);
  expect(discard.disabled).toBe(false);
  await act(async () => discard.click());
  expect(game.chooseOath).toHaveBeenCalledWith({
    signer: game.signer,
    explorerId: army.explorerId,
    expectedPick: game.progress.oath_pick,
    oath: null,
    replace: null,
  });
  await act(async () => document.querySelector<HTMLButtonElement>(`[data-oath-id="${oaths.FOX}"]`)!.click());
  await act(async () => document.querySelector<HTMLButtonElement>("[data-oath-swear] button")!.click());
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
  const redraws = () => [...document.querySelectorAll<HTMLButtonElement>("[data-reroll-oath] button")];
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
  expect(redraws().map((redraw) => [redraw.parentElement!.dataset.rerollOath, redraw.disabled])).toEqual([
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
  await act(async () => document.querySelector<HTMLButtonElement>('[role="alertdialog"] button:last-child')!.click());
  expect(game.rerollOath).toHaveBeenCalledWith({
    signer: game.signer,
    explorerId: army.explorerId,
    expectedPick: offer,
    index: 2,
  });
  show(offer + oaths.REROLLED, price, undefined);
  expect(redraws()).toHaveLength(0);
  show(offer + (oaths.REROLLED << 3), price, undefined);
  expect(redraws().map((redraw) => [redraw.parentElement!.dataset.rerollOath, redraw.disabled])).toEqual([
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
