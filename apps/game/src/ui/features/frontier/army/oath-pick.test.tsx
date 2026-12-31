import { useIsWindowOpen } from "@/launcher/windows/open-windows";
import { setViewportWidth } from "@/shell/frame/test-viewport";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { words } from "@/ui/design-system/kit/words";
import { formatCount, formatPercent, formatShort, sharedWords } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { oathEffectDescription, oathName } from "./oath-details";

import { nativeFragmentConstants, nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import type { DockArmy } from "../hud/dock-armies";

const state = vi.hoisted(() => ({
  chooseOath: vi.fn(() => Promise.resolve({ transaction_hash: "0x8" })),
  rerollOath: vi.fn(() => Promise.resolve({ transaction_hash: "0x9" })),
  fragments: 100 as number | null,
  rerollsHeld: 0,
  canReroll: true,
  signer: { address: "0x111" },
  progress: {
    game_id: 1,
    explorer_id: 12n,
    logistics: 0,
    oath_slots: 2,
    oaths: 0,
    oath_pick: 0,
  },
  pickBase: {
    attackStamina: 30,
    revealStamina: 20,
    maxStamina: 180,
    staminaPerSecond: 0.5 / 60,
    deepLossPerTick: 200,
  },
}));

const army = {
  explorerId: 12,
  number: 1,
  label: "Army 1",
  art: "knight-t1",
  troops: 1_498,
  troopsFact: { category: "Knight" } as Pick<DockArmy["troopsFact"], "category">,
  stamina: { current: 100, max: 216 },
  secondsToFull: 232,
};

vi.mock("@/hooks/helpers/use-native-facts", () => ({
  useNativeFacts: () => ({
    store: { get: (model: string) => (model === "ArmyProgress" ? state.progress : undefined) },
  }),
  useTickSelection: () => null,
}));
vi.mock("@/utils/can-issue-orders", () => ({ canIssueOrders: () => true }));
vi.mock("../hud/dock-armies", () => ({ useDockArmies: () => [army] }));
vi.mock("../value/fragments", () => ({
  useFragmentsHeld: () => state.fragments,
  useFragmentCommandEnabled: (command: string) => command === "RerollOath" && state.canReroll,
}));
vi.mock("../value/shop-items", () => ({
  useAccountItemCount: (kind: string) => (kind === "OathReroll" ? state.rerollsHeld : 0),
}));
vi.mock("../pick-effect-text", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../pick-effect-text")>()),
  usePickEffectBase: () => () => state.pickBase,
}));

import { useUIStore } from "@/hooks/store/use-ui-store";
import { FrontierOathPick } from "./oath-pick";
import { showVictoryBurst, victoryBurstDue, VictoryBurst } from "../sites/victory-burst";
import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { InGame } from "@/testing/in-game";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

const EMPTY_GAME = new NativeFactStore();
const PRICE = formatShort(nativeFragmentConstants.ITEM_PRICE_OATH_REROLL);

let host: HTMLDivElement;
let root: Root;

const pickArmy = (explorerId: number | null) =>
  act(() => useUIStore.setState((ui) => ({ entityActions: { ...ui.entityActions, selectedEntityId: explorerId } })));
const WindowState = () => <output>{String(useIsWindowOpen())}</output>;
const draw = () =>
  act(() =>
    root.render(
      <InGame
        store={EMPTY_GAME}
        systemCalls={{ choose_oath: state.chooseOath, reroll_oath: state.rerollOath } as never}
        player={state.signer.address}
      >
        <WindowState />
        <FrontierOathPick realm={{ game_id: 1 } as never} />
      </InGame>,
    ),
  );
const cards = () => [...document.querySelectorAll<HTMLElement>("[data-oath-card]")];
const litOath = () =>
  Number(document.querySelector<HTMLElement>('[data-oath-id][aria-pressed="true"]')?.dataset.oathId);
const swear = () => document.querySelector<HTMLButtonElement>("[data-oath-swear] button")!;
const question = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
const answer = (button: "cancel" | "verb") =>
  act(async () =>
    document
      .querySelector<HTMLButtonElement>(`[role="alertdialog"] button${button === "verb" ? ":last-child" : ""}`)!
      .click(),
  );
const shownIn = (mark: string) => cards().map((card) => card.querySelector(mark)?.textContent ?? null);
const heroes = () => shownIn("[data-oath-hero]");
const isNew = () => cards().map((card) => card.hasAttribute("data-fresh"));
const redraws = () => [...document.querySelectorAll<HTMLElement>("[data-reroll-oath]")];
const pricesAsked = () => redraws().map((reroll) => reroll.textContent);
const headChip = () => document.querySelector("[data-reroll-cost]")?.textContent ?? null;
const swapCard = (index: number) =>
  act(async () => document.querySelector<HTMLButtonElement>(`[data-reroll-oath="${index}"] button`)!.click());
const rerollCard = async (index: number) => {
  await swapCard(index);
  await answer("verb");
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  standGameInterfaceInTestPage();
  vi.clearAllMocks();
  state.fragments = 100;
  state.pickBase.deepLossPerTick = 200;
  state.rerollsHeld = 0;
  state.canReroll = true;
  state.progress.oath_slots = 2;
  state.progress.oaths = 0;
  state.progress.oath_pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
  pickArmy(army.explorerId);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  pickArmy(null);
  vi.unstubAllGlobals();
});

it("shows Enlightenment as its share of the game's regen, and Perfection's loss limit after an if", () => {
  state.progress.oath_pick = oaths.ENLIGHTENMENT - 1 + ((oaths.PERFECTION - 1) << 4) + ((oaths.RAGE - 1) << 8);
  draw();
  const regenShare = oaths.ENLIGHTENMENT_REGEN_STAMINA / 3600 / state.pickBase.staminaPerSecond;
  expect(cards().map((card) => card.querySelector("[data-oath-figure]")?.textContent)).toEqual([
    `${formatPercent(regenShare, { signed: true })}${words.pickEffect.oathStaminaRegen}`,
    `${formatPercent((oaths.PERFECTION_PAY_PERCENT - 100) / 100, { signed: true })}${words.pickEffect.siteRewardsUnderLoss(formatPercent(oaths.PERFECTION_LOSS_PERCENT / 100))}`,
    `${formatPercent((oaths.RAGE_PAY_PERCENT - 100) / 100, { signed: true })}${words.pickEffect.siteRewards}`,
  ]);
});

it("waits while the clear's Victory burst is due at the blow and while it plays, and opens the moment a tap ends it", () => {
  setBlockTimestampSource(() => 1_000);
  const tick = vi.spyOn(configManager, "getTick").mockReturnValue(60);
  act(() =>
    root.render(
      <InGame
        store={EMPTY_GAME}
        systemCalls={{ choose_oath: state.chooseOath, reroll_oath: state.rerollOath } as never}
        player={state.signer.address}
      >
        <>
          <VictoryBurst />
          <WindowState />
          <FrontierOathPick realm={{ game_id: 1 } as never} />
        </>
      </InGame>,
    ),
  );
  act(() => victoryBurstDue({ siteId: 1, kind: "Camp", reward: null }));
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
  act(() => showVictoryBurst({ siteId: 1, kind: "Camp", reward: null }, { x: 200, y: 300 }, []));
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(document.querySelector("[data-oath-pick]")).not.toBeNull();
  setBlockTimestampSource(null);
  tick.mockRestore();
});

it("waits on its army until the army is picked, then offers three compact cards and swears the one chosen by name", async () => {
  pickArmy(null);
  draw();
  expect(document.querySelector("[data-oath-pick]")).toBeNull();
  pickArmy(army.explorerId);
  expect(document.querySelector("[data-oath-pick]")).not.toBeNull();
  expect(shownIn("[data-oath-id]").map((face, index) => face?.includes(["Power", "Fox", "Rage"][index]!))).toEqual([
    true,
    true,
    true,
  ]);
  expect(heroes()).toEqual(["+20%", "20 → 16", "+25%"]);
  expect(shownIn("[data-oath-figure]")).toEqual([
    `+20%${words.pickEffect.battleDamageDealt}`,
    `20 → 16${words.pickEffect.revealTileStamina}`,
    `+25%${words.pickEffect.siteRewards}`,
  ]);
  expect(pricesAsked()).toEqual([PRICE, PRICE, PRICE]);
  expect(headChip()).toBeNull();
  expect(document.querySelector("[data-oath-pick]")?.textContent).toContain("Slot 1 of 2 · 1,498 Knights");
  expect(litOath()).toBe(oaths.POWER);
  await act(async () => document.querySelector<HTMLButtonElement>(`[data-oath-id="${oaths.FOX}"]`)!.click());
  expect(litOath()).toBe(oaths.FOX);
  expect(state.chooseOath).not.toHaveBeenCalled();
  await act(async () => swear().click());
  expect(state.chooseOath).toHaveBeenCalledWith({
    signer: state.signer,
    explorerId: army.explorerId,
    expectedPick: state.progress.oath_pick,
    oath: oaths.FOX,
    replace: null,
  });
});

it("asks which held Oath the card replaces when every slot is held, and swears it in its place", async () => {
  state.progress.oath_slots = 1;
  state.progress.oaths = 1 << (oaths.GIANTS - 1);
  draw();
  await act(async () => swear().click());
  const incoming = document.querySelector<HTMLElement>("[data-incoming-oath]");
  expect(incoming?.dataset.incomingOath).toBe(String(oaths.POWER));
  expect(incoming?.textContent).toBe(oathName(oaths.POWER) + oathEffectDescription(oaths.POWER, state.pickBase));
  const replaceButton = document.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.GIANTS}"]`)!;
  expect(replaceButton.getAttribute("aria-label")).toBe("Replace Giants");
  await act(async () => replaceButton.click());
  await answer("verb");
  expect(state.chooseOath).toHaveBeenCalledWith({
    signer: state.signer,
    explorerId: army.explorerId,
    expectedPick: state.progress.oath_pick,
    oath: oaths.POWER,
    replace: oaths.GIANTS,
  });
});

it("reads an offer rerolled under Release 33 as spent: no Swap and the head Used, with no card marked New", () => {
  state.progress.oath_pick = oaths.GIANTS - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8) + oaths.REROLLED;
  draw();
  expect(headChip()).toBeNull();
  expect(document.querySelectorAll("[data-reroll-oath]")).toHaveLength(0);
  expect(isNew()).toEqual([false, false, false]);
  expect(litOath()).toBe(oaths.GIANTS);
});

it("marks each rerolled card New on its own while the others keep their Swap, each with its price, until all 3 are rerolled", async () => {
  const flag = (index: number) => oaths.REROLLED << (index + 1);
  draw();
  await rerollCard(0);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 0 }));
  state.progress.oath_pick = oaths.GIANTS - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8) + flag(0);
  draw();
  expect(pricesAsked()).toEqual([PRICE, PRICE]);
  expect(redraws().map((b) => b.dataset.rerollOath)).toEqual(["1", "2"]);
  expect(isNew()).toEqual([true, false, false]);
  expect(litOath()).toBe(oaths.GIANTS);

  await rerollCard(2);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 2 }));
  state.progress.oath_pick = oaths.GIANTS - 1 + ((oaths.FOX - 1) << 4) + ((oaths.TITANS - 1) << 8) + flag(0) + flag(2);
  draw();
  expect(redraws().map((b) => b.dataset.rerollOath)).toEqual(["1"]);
  expect(isNew()).toEqual([true, false, true]);

  await rerollCard(1);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
  state.progress.oath_pick =
    oaths.GIANTS - 1 + ((oaths.SKILL - 1) << 4) + ((oaths.TITANS - 1) << 8) + flag(0) + flag(1) + flag(2);
  draw();
  expect(document.querySelectorAll("[data-reroll-oath]")).toHaveLength(0);
  expect(isNew()).toEqual([true, true, true]);
});

it("discards the pick with no stamina gain or preview", async () => {
  draw();
  const discard = document.querySelector<HTMLButtonElement>("[data-oath-discard] button")!;
  expect(discard.textContent).toBe(words.oathPick.discard);
  expect(discard.disabled).toBe(false);
  await act(async () => discard.click());
  expect(state.chooseOath).toHaveBeenCalledWith(expect.objectContaining({ oath: null, replace: null }));
});

it("puts Choose another alone at the foot while a held Oath is picked to lose, and goes back to the offer from it", async () => {
  state.progress.oath_slots = 1;
  state.progress.oaths = 1 << (oaths.GIANTS - 1);
  draw();
  await act(async () => swear().click());
  expect(document.querySelector("[data-oath-discard]")).toBeNull();
  expect(cards()).toHaveLength(0);
  const another = [...document.querySelectorAll<HTMLButtonElement>("[data-oath-pick] button")].at(-1)!;
  expect(another.textContent).toBe(words.oathPick.another);
  await act(async () => another.click());
  expect(cards()).toHaveLength(3);
});

it("keeps a long arrow figure whole, and says the chosen card alone is picked", () => {
  state.pickBase.deepLossPerTick = 2_000;
  state.progress.oath_pick = oaths.DETECTION - 1 + ((oaths.VITRIOL - 1) << 4) + ((oaths.REFLECTION - 1) << 8);
  draw();
  expect(cards().map((card) => card.querySelector("[data-oath-id]")?.getAttribute("aria-pressed"))).toEqual([
    "true",
    "false",
    "false",
  ]);
  expect(heroes()[1]).toMatch(/^2,000 → [\d,]+$/);
});

it("explains the exact Fragment shortfall on an unavailable reroll", () => {
  state.fragments = nativeFragmentConstants.ITEM_PRICE_OATH_REROLL - 1;
  draw();
  const swap = redraws()[0]!;
  expect(swap.querySelector("button")?.disabled).toBe(true);
  expect(swap.querySelector('[role="tooltip"]')?.textContent).toBe(words.armySkins.sealShort(1));
});

it("enables Swap using held Oath Reroll items even with zero Fragments", async () => {
  state.fragments = 0;
  state.rerollsHeld = 3;
  draw();
  const swaps = [...document.querySelectorAll<HTMLButtonElement>("[data-use-oath-reroll] button")];
  expect(swaps).toHaveLength(3);
  expect(swaps.every((button) => !button.disabled)).toBe(true);
  expect(pricesAsked()).toEqual(["1", "1", "1"]);
  expect(headChip()).toBe(words.shop.itemShort("OathReroll", 3));
  expect(swaps[0]?.getAttribute("aria-label")).toBe(words.oathPick.rerollWithItem("Power", 3));
  await act(async () => swaps[0]!.click());
  expect(question()?.textContent).toContain(words.oathPick.rerollPaysItem);
  await answer("verb");
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 0 }));
});

it("hides Swap when RerollOath is disabled in SliceRules.command_mask even with Fragments and held rerolls", () => {
  state.fragments = 1_000;
  state.rerollsHeld = 3;
  state.canReroll = false;
  draw();
  expect(document.querySelectorAll("[data-reroll-oath]")).toHaveLength(0);
  expect(headChip()).toBeNull();
});

it("asks before a reroll spends: Cancel spends nothing, and the verb spends once, for the price it named", async () => {
  draw();
  await swapCard(1);
  expect(question()?.getAttribute("aria-label")).toBe(words.oathPick.rerollQuestion(oathName(oaths.FOX)));
  const confirm = question()!.querySelector("button:last-child")!;
  expect(confirm.getAttribute("aria-label")).toBe(words.oathPick.reroll);
  expect(confirm.textContent).toBe("");
  expect(question()?.textContent).toContain(
    words.oathPick.rerollPays(formatCount(nativeFragmentConstants.ITEM_PRICE_OATH_REROLL, sharedWords.fragments)),
  );
  expect(document.querySelector<HTMLElement>('[data-reroll-oath="1"]')?.dataset.asked).toBe("");
  expect(document.querySelector("[data-oath-swear]")).toBeNull();
  await answer("cancel");
  expect(state.rerollOath).not.toHaveBeenCalled();
  expect(question()).toBeNull();
  expect(litOath()).toBe(oaths.POWER);
  expect(swear().textContent).toBe(words.oathPick.swear);

  await rerollCard(1);
  expect(state.rerollOath).toHaveBeenCalledTimes(1);
  expect(state.rerollOath).toHaveBeenCalledWith({
    signer: state.signer,
    explorerId: army.explorerId,
    expectedPick: state.progress.oath_pick,
    index: 1,
  });
  expect(question()).toBeNull();
});

it("asks before a replace, naming the Oath lost and the Oath sworn; Cancel keeps both and the verb swears it in its place", async () => {
  state.progress.oath_slots = 2;
  state.progress.oaths = (1 << (oaths.GIANTS - 1)) | (1 << (oaths.SKILL - 1));
  draw();
  await act(async () => document.querySelector<HTMLButtonElement>(`[data-oath-id="${oaths.RAGE}"]`)!.click());
  await act(async () => swear().click());
  await act(async () => document.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.SKILL}"]`)!.click());
  expect(question()?.getAttribute("aria-label")).toBe(
    words.oathPick.replaceQuestion(oathName(oaths.SKILL), oathName(oaths.RAGE)),
  );
  expect(question()?.textContent).toContain(words.oathPick.replaceLoses(oathName(oaths.SKILL)));
  await answer("cancel");
  expect(state.chooseOath).not.toHaveBeenCalled();
  expect(document.querySelectorAll("[data-replace-oath]")).toHaveLength(2);

  await act(async () => document.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.SKILL}"]`)!.click());
  await answer("verb");
  expect(state.chooseOath).toHaveBeenCalledTimes(1);
  expect(state.chooseOath).toHaveBeenCalledWith({
    signer: state.signer,
    explorerId: army.explorerId,
    expectedPick: state.progress.oath_pick,
    oath: oaths.RAGE,
    replace: oaths.SKILL,
  });
});

it.each([390, 1440])("leaves a tactic waiting until the army is selected again at %i px", (width) => {
  setViewportWidth(width);
  draw();
  act(() => document.querySelector<HTMLButtonElement>(`[data-oath-pick] button[aria-label="${words.close}"]`)!.click());
  expect(cards()).toHaveLength(0);
  expect(state.chooseOath).not.toHaveBeenCalled();
  pickArmy(army.explorerId);
  expect(cards()).toHaveLength(3);
});

it.each(["swear", "discard"])("shows sending only on the pending %s action", async (action) => {
  let finish!: () => void;
  state.chooseOath.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ transaction_hash: "0x8" });
      }),
  );
  draw();
  const button = (key: string) => document.querySelector<HTMLButtonElement>(`[data-oath-${key}] button`)!;
  await act(async () => button(action).click());
  try {
    expect(button(action).getAttribute("aria-busy")).toBe("true");
    expect(button(action).textContent).toContain(words.sending);
    expect(button(action === "discard" ? "swear" : "discard").hasAttribute("aria-busy")).toBe(false);
  } finally {
    await act(async () => finish());
  }
});

it("keeps Discard idle when a pending reroll confirmation closes", async () => {
  let finish!: () => void;
  state.rerollOath.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ transaction_hash: "0x9" });
      }),
  );
  draw();
  await swapCard(1);
  await answer("verb");
  try {
    act(() =>
      document.querySelector<HTMLButtonElement>(`[data-oath-pick] button[aria-label="${words.close}"]`)!.click(),
    );
    const discard = document.querySelector<HTMLButtonElement>("[data-oath-discard] button")!;
    expect(discard.disabled).toBe(true);
    expect(discard.textContent).toBe(words.oathPick.discard);
    expect(discard.hasAttribute("aria-busy")).toBe(false);
  } finally {
    await act(async () => finish());
  }
});

it("steps the phone HUD aside while a Tactic choice is open", () => {
  setViewportWidth(390);
  draw();
  expect(host.querySelector("output")?.textContent).toBe("true");
  pickArmy(null);
  expect(host.querySelector("output")?.textContent).toBe("false");
});
