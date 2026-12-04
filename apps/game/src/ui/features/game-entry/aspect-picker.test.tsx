import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { aspectName, ordersOfAspect } from "@bibliothecadao/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AspectPicker, aspectOffer, type AspectMembers } from "./aspect-picker";
import { ASPECT_STEP_WORDS } from "@/ui/design-system/kit/words";

const MEMBERS: AspectMembers = { 1: 38, 2: 21, 3: 1, 4: 0 };
const FOX = 4;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

const draw = (props: Partial<Parameters<typeof AspectPicker>[0]> = {}) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  const onChoose = props.onChoose ?? vi.fn();
  const onSelectOrder = props.onSelectOrder ?? vi.fn();
  act(() =>
    root!.render(
      <AspectPicker
        members={MEMBERS}
        realmOrder={null}
        keptOrder={null}
        chosen={null}
        selectedOrder={null}
        joining={null}
        offered={null}
        onChoose={onChoose}
        onSelectOrder={onSelectOrder}
        {...props}
      />,
    ),
  );
  return {
    onChoose,
    onSelectOrder,
    cards: [...host.querySelectorAll<HTMLButtonElement>(".app-aspect-card")],
    orders: [...host.querySelectorAll<HTMLButtonElement>(".aspect-picker__order")],
  };
};

const pressed = (cards: HTMLButtonElement[]) =>
  cards.filter((card) => card.getAttribute("aria-pressed") === "true").map((card) => card.getAttribute("data-aspect"));

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("AspectPicker", () => {
  it("offers the four Aspects in the design's order, each with its four crests and its members", () => {
    const { cards } = draw();
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Join Prowess",
      "Join Luminary",
      "Join Havoc",
      "Join Insight",
    ]);
    expect(cards.map((card) => card.querySelector(".aspect-picker__members")?.textContent)).toEqual([
      "38 members",
      "21 members",
      "1 member",
      "0 members",
    ]);
    expect(cards[0]!.querySelector('[data-aspect-mark="1"]')).not.toBeNull();
    expect(cards[0]!.querySelectorAll('[data-icon^="order-"]')).toHaveLength(4);
  });

  it("preselects the Aspect with the fewest members with its Orders, selects no Order until one is tapped, and chooses the Aspect tapped", () => {
    const { onChoose, onSelectOrder, cards, orders } = draw();
    expect(pressed(cards)).toEqual([aspectName(4)]);
    expect(orders.map((order) => order.getAttribute("aria-label"))).toEqual(
      ordersOfAspect(4).map(({ fullOrderName }) => `Play as ${fullOrderName}`),
    );
    expect(orders.map((order) => order.getAttribute("aria-pressed"))).toEqual(["false", "false", "false", "false"]);
    act(() => cards[2]!.click());
    expect(onChoose).toHaveBeenCalledWith(3);
    expect(onSelectOrder).not.toHaveBeenCalled();
  });

  it("offers the chosen Aspect's four Orders, highlights the selected Order, and selects without founding", () => {
    const havoc = ordersOfAspect(3);
    const { onSelectOrder, cards, orders } = draw({ chosen: 3, selectedOrder: havoc[2]!.orderId });
    expect(cards.map((card) => card.getAttribute("aria-pressed") === "true")).toEqual([false, false, true, false]);
    expect(orders.map((order) => order.getAttribute("aria-label"))).toEqual(
      havoc.map(({ fullOrderName }) => `Play as ${fullOrderName}`),
    );
    expect(orders.map((order) => order.getAttribute("aria-pressed") === "true")).toEqual([false, false, true, false]);
    expect(orders[2]!.hasAttribute("data-chosen")).toBe(true);
    act(() => orders[1]!.click());
    expect(onSelectOrder).toHaveBeenCalledTimes(1);
    expect(onSelectOrder).toHaveBeenCalledWith(havoc[1]!.orderId);
  });

  it("spins the Order being founded in and lets nothing else be tapped", () => {
    const luminary = ordersOfAspect(2)[0]!;
    const { onChoose, onSelectOrder, cards, orders } = draw({
      chosen: 2,
      selectedOrder: luminary.orderId,
      joining: luminary.orderId,
    });
    expect(cards[1]!.getAttribute("aria-label")).toBe("Joining Luminary…");
    expect(cards[1]!.getAttribute("aria-busy")).toBe("true");
    expect(orders[0]!.getAttribute("aria-label")).toBe(`Creating Realm as ${luminary.fullOrderName}…`);
    expect([...cards, ...orders].every((button) => button.disabled)).toBe(true);
    act(() => cards[3]!.click());
    act(() => orders[1]!.click());
    expect(onChoose).not.toHaveBeenCalled();
    expect(onSelectOrder).not.toHaveBeenCalled();
  });

  it("shows a held Realm's home the Aspect of its Order, chosen, and asks nothing", () => {
    const { cards, orders } = draw({ realmOrder: FOX, chosen: 1 });
    expect(orders).toHaveLength(0);
    expect(host!.querySelector(".aspect-picker__head h2")?.textContent).toBe("Your Aspect");
    expect(host!.querySelector(".aspect-picker__head p")?.textContent).toBe(
      ASPECT_STEP_WORDS.realmsAspect("Order of the Fox", "Insight"),
    );
    expect(cards.map((card) => card.getAttribute("aria-pressed") === "true")).toEqual([false, false, false, true]);
    expect(cards.every((card) => card.disabled)).toBe(true);
  });

  it("breaks a tie for the fewest members by the catalog's order, and draws no count while the members are being read", () => {
    const counted = (cards: HTMLButtonElement[]) =>
      cards.filter((card) => card.querySelector(".aspect-picker__members")).length;
    const { cards } = draw({ members: { 1: 5, 2: 3, 3: 3, 4: 9 } });
    expect(pressed(cards)).toEqual([aspectName(2)]);
    expect(counted(cards)).toBe(4);
    act(() => root?.unmount());
    host?.remove();
    expect(counted(draw({ members: null }).cards)).toBe(0);
  });

  it("preselects nothing while the counts, the invite or the kept Order are still being read", () => {
    expect(pressed(draw({ waiting: true }).cards)).toEqual([]);
    act(() => root?.unmount());
    host?.remove();
    const { cards, orders } = draw({ members: null });
    expect(pressed(cards)).toEqual([]);
    expect(orders).toHaveLength(0);
  });

  it("lists a friend's invited Aspect first, preselected and marked, names who invited, every card still open", () => {
    const { onChoose, cards } = draw({ offered: { aspect: 3, sender: "Linden" } });
    expect(pressed(cards)).toEqual([aspectName(3)]);
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Join Havoc",
      "Join Prowess",
      "Join Luminary",
      "Join Insight",
    ]);
    expect(cards.map((card) => card.querySelector("[data-aspect-invited]")?.textContent ?? null)).toEqual([
      "Invited",
      null,
      null,
      null,
    ]);
    expect(host!.querySelector(".aspect-picker__invited")?.textContent).toBe(
      ASPECT_STEP_WORDS.invitedTo("Linden", "Havoc"),
    );
    expect(cards.every((card) => !card.disabled)).toBe(true);
    act(() => cards[3]!.click());
    expect(onChoose).toHaveBeenCalledWith(4);
  });

  it("names no sender when the invite's sender has no name yet", () => {
    draw({ offered: { aspect: 2, sender: null } });
    expect(host!.querySelector(".aspect-picker__invited")?.textContent).toBe(
      ASPECT_STEP_WORDS.invitedTo(null, "Luminary"),
    );
  });

  it("keeps a held Realm's Aspect and the plain order whatever a link invited to", () => {
    const { cards } = draw({ realmOrder: FOX, offered: { aspect: 3, sender: "Linden" } });
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Join Prowess",
      "Join Luminary",
      "Join Havoc",
      "Join Insight",
    ]);
    expect(host!.querySelector("[data-aspect-invited]")).toBeNull();
    expect(host!.querySelector(".aspect-picker__invited")).toBeNull();
    expect(cards.map((card) => card.getAttribute("aria-pressed") === "true")).toEqual([false, false, false, true]);
  });
});

describe("aspectOffer", () => {
  const GAME = { chainId: "0x5245414c4d53", gameId: 8 };
  const link = { kind: "aspect" as const, chainId: GAME.chainId, gameId: 8, moment: 2, name: "Linden" };

  it("offers the Aspect of an invite made for this chain and game", () => {
    expect(aspectOffer(link, GAME)).toEqual({ aspect: 2, sender: "Linden" });
    expect(aspectOffer({ ...link, name: null }, GAME)).toEqual({ aspect: 2, sender: null });
  });

  it("offers the Aspect of an invite made before the season, in whichever game founds the home", () => {
    expect(aspectOffer({ kind: "aspect", chainId: null, gameId: null, moment: 3, name: "Dana" }, GAME)).toEqual({
      aspect: 3,
      sender: "Dana",
    });
  });

  it("offers nothing for another game, another chain, another kind of link or none", () => {
    expect(aspectOffer({ ...link, gameId: 9 }, GAME)).toBeNull();
    expect(aspectOffer({ ...link, chainId: "0x1" }, GAME)).toBeNull();
    expect(aspectOffer({ ...link, kind: "frontier-day" }, GAME)).toBeNull();
    expect(aspectOffer(null, GAME)).toBeNull();
  });

  it("refuses an invite whose Aspect the catalog does not hold", () => {
    expect(() => aspectOffer({ ...link, moment: 5 }, GAME)).toThrow("Unknown Aspect 5");
  });
});
