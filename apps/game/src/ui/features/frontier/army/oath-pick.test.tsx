import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HUD_QUERIES } from "@/tokens";
import { installHudSheet } from "@/ui/design-system/kit/hud-sheet-test-support";
import { words } from "@/ui/design-system/kit/words";
import { formatCount, formatPercent, formatShort, sharedWords } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { oathName } from "./oath-details";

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
const draw = () =>
  act(() =>
    root.render(
      <InGame
        store={EMPTY_GAME}
        systemCalls={{ choose_oath: state.chooseOath, reroll_oath: state.rerollOath } as never}
        player={state.signer.address}
      >
        <FrontierOathPick realm={{ game_id: 1 } as never} />
      </InGame>,
    ),
  );
const cards = () => [...host.querySelectorAll<HTMLElement>(".oath-choice")];
const swear = () => host.querySelector<HTMLButtonElement>("[data-oath-swear]")!;
const question = () => host.querySelector<HTMLElement>('[role="alertdialog"]');
const answer = (button: "cancel" | "verb") =>
  act(async () =>
    host
      .querySelector<HTMLButtonElement>(
        `[role="alertdialog"] footer button:${button === "verb" ? "last-child" : "first-child"}`,
      )!
      .click(),
  );
const headChip = () => host.querySelector(".oath-pick__head .ui-chip")?.textContent ?? null;
const swapCard = (index: number) =>
  act(async () => host.querySelector<HTMLButtonElement>(`[data-reroll-oath="${index}"]`)!.click());
const rerollCard = async (index: number) => {
  await swapCard(index);
  await answer("verb");
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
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
          <FrontierOathPick realm={{ game_id: 1 } as never} />
        </>
      </InGame>,
    ),
  );
  act(() => victoryBurstDue());
  expect(host.querySelector("[data-oath-pick]")).toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(host.querySelector("[data-oath-pick]")).toBeNull();
  act(() => showVictoryBurst({ siteId: 1, kind: "Camp", reward: null, troopsLost: 0 }, { x: 200, y: 300 }));
  expect(host.querySelector("[data-oath-pick]")).toBeNull();
  act(() => window.dispatchEvent(new Event("pointerdown")));
  expect(host.querySelector("[data-oath-pick]")).not.toBeNull();
  setBlockTimestampSource(null);
  tick.mockRestore();
});

it("waits on its army until the army is picked, then offers three compact cards and swears the one chosen by name", async () => {
  pickArmy(null);
  draw();
  expect(host.querySelector("[data-oath-pick]")).toBeNull();
  pickArmy(army.explorerId);
  expect(host.querySelector("[data-oath-pick]")).not.toBeNull();
  expect(cards().every((card) => card.style.getPropertyValue("--hud-aspect").length > 0)).toBe(true);
  expect(cards().map((card) => card.querySelector(".oath-choice__name")?.textContent)).toEqual([
    "Power",
    "Fox",
    "Rage",
  ]);
  expect(cards().map((card) => card.querySelector(".oath-choice__effect")?.textContent)).toEqual([
    "+20%",
    "20 → 16",
    "+25%",
  ]);
  expect(cards().map((card) => card.querySelector(".oath-choice__unit")?.textContent)).toEqual([
    words.pickEffect.battleDamageDealt,
    words.pickEffect.revealTileStamina,
    words.pickEffect.siteRewards,
  ]);
  expect(host.querySelectorAll("[data-reroll-oath]")).toHaveLength(3);
  expect(headChip()).toBe(PRICE);
  expect(host.querySelector(".oath-pick__title span")?.textContent).toBe("Slot 1 of 2 · 1,498 Knights");
  expect(swear().textContent).toBe("Swear Power");
  await act(async () => host.querySelector<HTMLButtonElement>(`[data-oath-id="${oaths.FOX}"]`)!.click());
  expect(swear().textContent).toBe("Swear Fox");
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
  const replaceButton = host.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.GIANTS}"]`)!;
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
  expect(host.querySelectorAll("[data-reroll-oath]")).toHaveLength(0);
  expect(cards().map((card) => card.querySelector(".oath-choice__new"))).toEqual([null, null, null]);
  expect(swear().textContent).toBe("Swear Giants");
});

it("marks each rerolled card New on its own while the others keep their Swap, and drops the price once all 3 are rerolled", async () => {
  const flag = (index: number) => oaths.REROLLED << (index + 1);
  draw();
  await rerollCard(0);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 0 }));
  state.progress.oath_pick = oaths.GIANTS - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8) + flag(0);
  draw();
  expect(headChip()).toBe(PRICE);
  expect([...host.querySelectorAll<HTMLButtonElement>("[data-reroll-oath]")].map((b) => b.dataset.rerollOath)).toEqual([
    "1",
    "2",
  ]);
  expect(cards().map((card) => card.querySelector(".oath-choice__new")?.textContent ?? null)).toEqual([
    words.oathPick.fresh,
    null,
    null,
  ]);
  expect(swear().textContent).toBe("Swear Giants");

  await rerollCard(2);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 2 }));
  state.progress.oath_pick = oaths.GIANTS - 1 + ((oaths.FOX - 1) << 4) + ((oaths.TITANS - 1) << 8) + flag(0) + flag(2);
  draw();
  expect([...host.querySelectorAll<HTMLButtonElement>("[data-reroll-oath]")].map((b) => b.dataset.rerollOath)).toEqual([
    "1",
  ]);
  expect(cards().map((card) => card.querySelector(".oath-choice__new")?.textContent ?? null)).toEqual([
    words.oathPick.fresh,
    null,
    words.oathPick.fresh,
  ]);

  await rerollCard(1);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
  state.progress.oath_pick =
    oaths.GIANTS - 1 + ((oaths.SKILL - 1) << 4) + ((oaths.TITANS - 1) << 8) + flag(0) + flag(1) + flag(2);
  draw();
  expect(headChip()).toBeNull();
  expect(host.querySelectorAll("[data-reroll-oath]")).toHaveLength(0);
  expect(cards().map((card) => card.querySelector(".oath-choice__new")?.textContent ?? null)).toEqual(
    Array(3).fill(words.oathPick.fresh),
  );
});

it("discards the pick with no stamina gain or preview", async () => {
  draw();
  const foot = host.querySelector<HTMLElement>(".oath-pick__foot")!;
  const buttons = [...foot.querySelectorAll<HTMLButtonElement>(":scope > .ui-button")];
  const discard = host.querySelector<HTMLButtonElement>("[data-oath-discard]")!;
  expect(buttons).toEqual([discard, swear()]);
  expect(discard.getAttribute("data-kind")).toBe("secondary");
  expect(swear().getAttribute("data-kind")).toBe("primary");
  expect(discard.textContent).toBe(words.oathPick.discard);
  expect(discard.disabled).toBe(false);
  expect(discard.querySelector("img")).toBeNull();
  await act(async () => discard.click());
  expect(state.chooseOath).toHaveBeenCalledWith(expect.objectContaining({ oath: null, replace: null }));
});

it("pairs compact Discard with a single-line truncatable Swear button across hud-sheet and oath-pick styles, then swaps to Choose another in replace mode", async () => {
  const hudSheet = installHudSheet();
  const oathSheet = document.createElement("style");
  oathSheet.textContent = readFileSync(join(__dirname, "oath-pick.css"), "utf8").replace(/theme\([^)]+\)/g, "8px");
  document.head.append(oathSheet);
  try {
    state.progress.oath_slots = 1;
    state.progress.oaths = 1 << (oaths.GIANTS - 1);
    state.progress.oath_pick = oaths.ENLIGHTENMENT - 1 + ((oaths.REFLECTION - 1) << 4) + ((oaths.FOX - 1) << 8);
    draw();
    const foot = host.querySelector<HTMLElement>(".oath-pick__foot")!;
    const discard = foot.querySelector<HTMLButtonElement>("[data-oath-discard]")!;
    const swearButton = swear();
    const swearIcon = swearButton.querySelector<HTMLImageElement>("img")!;
    const swearLabel = swearButton.querySelector<HTMLElement>(".oath-pick__swear-label")!;

    expect(getComputedStyle(foot).flexDirection).toBe("row");
    expect(getComputedStyle(discard).flexGrow).toBe("0");
    expect(getComputedStyle(discard).flexShrink).toBe("0");
    expect(getComputedStyle(discard).minHeight).toBe("44px");
    expect(getComputedStyle(discard).whiteSpace).toBe("nowrap");
    expect(getComputedStyle(swearButton).flexGrow).toBe("1");
    expect(getComputedStyle(swearButton).minWidth).toBe("0px");
    expect(getComputedStyle(swearButton).whiteSpace).toBe("nowrap");
    expect(getComputedStyle(swearIcon).flexShrink).toBe("0");
    expect(getComputedStyle(swearLabel).overflow).toBe("hidden");
    expect(getComputedStyle(swearLabel).textOverflow).toBe("ellipsis");
    expect(swearLabel.textContent).toBe(words.oathPick.swear(oathName(oaths.ENLIGHTENMENT)));

    await act(async () => swearButton.click());
    const replaceButton = host.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.GIANTS}"]`)!;
    expect(replaceButton.getAttribute("aria-label")).toBe(words.oathPick.replace(oathName(oaths.GIANTS)));
    expect(foot.querySelector("[data-oath-discard]")).toBeNull();
    expect(foot.querySelector("button")?.textContent).toBe(words.oathPick.another);
  } finally {
    oathSheet.remove();
    hudSheet.remove();
  }
});

it("sizes each Oath's figure by its own length, so a long arrow figure keeps one row, and keeps Selected on the chosen card", () => {
  state.pickBase.deepLossPerTick = 2_000;
  state.progress.oath_pick = oaths.DETECTION - 1 + ((oaths.VITRIOL - 1) << 4) + ((oaths.REFLECTION - 1) << 8);
  draw();
  expect(cards().map((card) => card.querySelector(".oath-choice__selected")?.textContent ?? null)).toEqual([
    words.oathPick.selected,
    null,
    null,
  ]);
  const effects = cards().map((card) => card.querySelector<HTMLElement>(".oath-choice__effect")!);
  expect(effects.map((effect) => Number(effect.style.getPropertyValue("--hero-chars")))).toEqual(
    effects.map((effect) => effect.textContent!.length),
  );
  expect(effects[1]!.textContent).toContain("→");
  expect(cards().every((card) => card.querySelector(".oath-choice__well") !== null)).toBe(true);
});

it("enables Swap using held Oath Reroll items even with zero Fragments", async () => {
  state.fragments = 0;
  state.rerollsHeld = 3;
  draw();
  const swaps = [...host.querySelectorAll<HTMLButtonElement>("[data-use-oath-reroll]")];
  expect(swaps).toHaveLength(3);
  expect(swaps.every((button) => !button.disabled)).toBe(true);
  expect(headChip()).toBe(words.oathPick.rerollsHeld(3));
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
  expect(host.querySelectorAll("[data-reroll-oath]")).toHaveLength(0);
  expect(host.querySelector(".oath-pick__head .ui-chip")).toBeNull();
});

it("places Selected and Swap in a top bar above the card pick button on desktop spread, and keeps New there after reroll", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === HUD_QUERIES.desktop,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  draw();
  expect(host.querySelector("[data-oath-pick]")?.hasAttribute("data-spread")).toBe(true);
  expect(headChip()).toBe(PRICE);
  for (const card of cards()) {
    const [bar, pick] = [...card.children];
    expect(bar?.className).toBe("oath-choice__bar");
    expect(pick?.className).toBe("oath-choice__pick");
    expect(bar?.querySelector("[data-reroll-oath]")).not.toBeNull();
    expect(pick?.querySelector("[data-reroll-oath]")).toBeNull();
  }
  expect(cards()[0]?.querySelector(".oath-choice__bar .oath-choice__selected")?.textContent).toBe(
    words.oathPick.selected,
  );
  expect(cards()[0]?.querySelector(".oath-choice__pick .oath-choice__selected")).toBeNull();

  await rerollCard(1);
  expect(state.rerollOath).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
  expect(swear().textContent).toBe(words.oathPick.swear(oathName(oaths.POWER)));

  state.progress.oath_pick =
    oaths.POWER - 1 + ((oaths.GIANTS - 1) << 4) + ((oaths.RAGE - 1) << 8) + (oaths.REROLLED << 2);
  draw();
  expect(cards().every((card) => card.firstElementChild?.className === "oath-choice__bar")).toBe(true);
  expect(cards()[1]?.querySelector(".oath-choice__bar .oath-choice__new")?.textContent).toBe(words.oathPick.fresh);
  expect([...host.querySelectorAll<HTMLButtonElement>("[data-reroll-oath]")].map((b) => b.dataset.rerollOath)).toEqual([
    "0",
    "2",
  ]);
});

it("asks before a reroll spends: Cancel spends nothing, and the verb spends once, for the price it named", async () => {
  draw();
  await swapCard(1);
  expect(question()?.getAttribute("aria-label")).toBe(words.oathPick.rerollQuestion(oathName(oaths.FOX)));
  expect(question()?.textContent).toContain(
    words.oathPick.rerollPays(formatCount(nativeFragmentConstants.ITEM_PRICE_OATH_REROLL, sharedWords.fragments)),
  );
  expect(host.querySelector<HTMLElement>('[data-reroll-oath="1"]')?.dataset.asked).toBe("");
  expect(host.querySelector("[data-oath-swear]")).toBeNull();
  await answer("cancel");
  expect(state.rerollOath).not.toHaveBeenCalled();
  expect(question()).toBeNull();
  expect(swear().textContent).toBe(words.oathPick.swear(oathName(oaths.POWER)));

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
  await act(async () => host.querySelector<HTMLButtonElement>(`[data-oath-id="${oaths.RAGE}"]`)!.click());
  await act(async () => swear().click());
  await act(async () => host.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.SKILL}"]`)!.click());
  expect(question()?.getAttribute("aria-label")).toBe(
    words.oathPick.replaceQuestion(oathName(oaths.SKILL), oathName(oaths.RAGE)),
  );
  expect(question()?.textContent).toContain(words.oathPick.replaceLoses(oathName(oaths.SKILL)));
  expect(question()?.dataset.tone).toBe("bad");
  await answer("cancel");
  expect(state.chooseOath).not.toHaveBeenCalled();
  expect(host.querySelectorAll("[data-replace-oath]")).toHaveLength(2);

  await act(async () => host.querySelector<HTMLButtonElement>(`[data-replace-oath="${oaths.SKILL}"]`)!.click());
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
