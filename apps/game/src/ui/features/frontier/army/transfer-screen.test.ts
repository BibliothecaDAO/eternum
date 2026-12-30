import { picturesOf } from "@/testing/game-interface";
import { bannerIconUrl, iconUrl } from "@/ui/design-system/icon-meaning";
import { emptyTransferLoadout } from "@bibliothecadao/eternum";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { buttonSeen, seenText } from "@/testing/frontier/drawn-sheet";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { words } from "@/ui/design-system/kit/words";

import { type TransferOrder, transferScreen, type TransferView } from "./transfer-screen";

const SPACE = { width: 390, height: 640, look: hudLook("frontier", true) };
const { transferTroops } = words;

let surface: HTMLElement;
let drawn: UiView;
beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  drawn = new UiView(surface, kitOf(SPACE.look).viewStyle);
});
afterEach(() => {
  drawn.dispose();
  surface.remove();
});

const orderOf = (given: Partial<TransferOrder> = {}): TransferOrder => ({
  notices: [],
  from: { name: "Army 1", art: "military", troops: 600, after: 500, leaves: false, stamina: undefined },
  to: { name: "Army 2", art: "military", troops: 900, after: 1_000, leaves: false, stamina: undefined },
  oathReady: undefined,
  amount: { label: transferTroops.amount("Army 1", "Army 2"), sent: 100, most: 600, held: 600, choose: vi.fn() },
  ends: emptyTransferLoadout,
  cap: undefined,
  verb: transferTroops.move(100),
  valid: true,
  sending: false,
  send: vi.fn(),
  asking: undefined,
  hasAsked: false,
  ...given,
});
const show = (state: TransferView["state"]) => {
  const close = vi.fn();
  drawn.show(() => column([transferScreen({ state, close }, SPACE)], SPACE));
  return close;
};
const showOrder = (given: Partial<TransferOrder> = {}) => {
  const order = orderOf(given);
  const close = show({ kind: "order", ...order });
  return { order, close };
};
const sides = () => [...surface.querySelectorAll("[data-transfer-side]")].map(seenText);
const field = () => surface.querySelector<HTMLInputElement>("[data-size-row] input:not([type=range])");

it("shows each army's troops now and after, and the stamina a merge takes", () => {
  showOrder({
    from: { ...orderOf().from, after: 0, leaves: true, stamina: { now: 40, max: 120, after: undefined } },
    to: { ...orderOf().to, after: 1_500, stamina: { now: 90, max: 120, after: 40 } },
  });
  expect(sides()).toEqual(["Army 140/120600→0", "Army 290/120→40900→1,500"]);
});

it("sends from its one button, and leaves by its Close", () => {
  const { order, close } = showOrder();
  buttonSeen(surface, order.verb)!.click();
  expect(order.send).toHaveBeenCalledOnce();
  surface.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!.click();
  expect(close).toHaveBeenCalledOnce();
});

it("holds the button while the amount is not one to send", () => {
  const { order } = showOrder({ valid: false, verb: transferTroops.pick });
  const held = buttonSeen(surface, transferTroops.pick)!;
  expect(held.disabled).toBe(true);
  held.click();
  expect(order.send).not.toHaveBeenCalled();
});

it("takes an amount typed in, and everything it may send from Max", () => {
  const { order } = showOrder();
  expect(field()!.getAttribute("aria-label")).toBe(order.amount.label);
  buttonSeen(surface, words.sizeRow.max)!.click();
  expect(order.amount.choose).toHaveBeenLastCalledWith(600);
});

it("names what the transfer ends, and nothing when it ends nothing", () => {
  const ending = () => surface.querySelector('[data-transfer-loadout="ends"]');
  showOrder();
  expect(ending()).toBeNull();
  showOrder({ ends: { ...emptyTransferLoadout, staminaLevel: 3, oathSlots: 2 } });
  expect(seenText(ending()!)).toBe(
    [transferTroops.ends, transferTroops.stamina(3), words.researchTree.oathSlots(2)].join(" · "),
  );
});

it("asks for a waiting Oath first, in place of the amount", () => {
  const open = vi.fn();
  const { order } = showOrder({ oathReady: { open }, valid: false });
  expect(field()).toBeNull();
  expect(buttonSeen(surface, order.verb)).toBeUndefined();
  buttonSeen(surface, words.oathPick.title)!.click();
  expect(open).toHaveBeenCalledOnce();
});

it("tells the receiving army's limit when it holds the amount back", () => {
  showOrder({ cap: 2_000 });
  expect(seenText(surface)).toContain(transferTroops.cap(2_000));
});

it("offers Close alone once an army is gone", () => {
  const line = transferTroops.noTroops(transferTroops.army, true);
  const close = show({ kind: "gone", line });
  expect(seenText(surface)).toContain(line);
  expect(field()).toBeNull();
  buttonSeen(surface, words.close)!.click();
  expect(close).toHaveBeenCalledOnce();
});

it("shows the merge shield in the heading and on the action", () => {
  const view: TransferView = { state: { kind: "order", ...orderOf() }, close: vi.fn() };
  const pictures = picturesOf(transferScreen(view, SPACE));
  expect(pictures).toContain(bannerIconUrl("merge-troops"));
  expect(pictures).toContain(iconUrl("merge-troops"));
});
