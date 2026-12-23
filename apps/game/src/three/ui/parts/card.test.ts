import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { UiLayout, type UiPlaced } from "../ui-layout";
import { APP_LOOK } from "../ui-look";
import { column, row, type UiNode } from "../ui-node";
import { UiView } from "../ui-view";

const { card, cardGrid } = kitOf(APP_LOOK);

let surface: HTMLElement;
let view: UiView;

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});
afterEach(() => {
  view.dispose();
  surface.remove();
});

const show = (node: UiNode) => view.show(() => node);

it("is picked by a press anywhere on it, and tells whether it is the chosen one", () => {
  const press = vi.fn();
  show(card({ title: "Base", line: "Classic look", press }));
  const button = surface.querySelector("button")!;
  expect(button.textContent).toBe("BaseClassic look");
  expect(button.getAttribute("aria-pressed")).toBe("false");
  button.click();
  expect(press).toHaveBeenCalledTimes(1);

  show(card({ title: "Base", state: "locked", chosen: true, press }));
  expect(surface.querySelector("button")!.getAttribute("aria-pressed")).toBe("true");
});

it("draws the chosen card's ring on a locked one too", () => {
  const { chosen, off } = APP_LOOK.surface.card;
  expect(card({ title: "Base", state: "locked", chosen: true }).paint).toEqual(chosen);
  expect(card({ title: "Base", state: "locked" }).paint).toEqual(off);
  expect(chosen).not.toEqual(off);
});

it("keeps the feet of a line of cards level when one title takes two lines", () => {
  const button = kitOf(APP_LOOK).button;
  const cards = ["Seal", "A stamina refill for ten armies"].map((title) =>
    card({ title, foot: button(`Buy ${title.length}`, () => {}) }),
  );
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(cardGrid(cards, { width: 300, across: 2, gap: 8 }), 0, 0, 300, 400);
  const everyBox = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(everyBox)];
  const feet = everyBox(placed).filter(({ node }) => node.element?.tag === "button");
  expect(feet.map(({ y }) => y - feet[0]!.y)).toEqual([0, 0]);
  expect(feet[0]!.y).toBeGreaterThan(50);
});

it("keeps its foot off its edge and off its title, though a long word takes the title to the edge", () => {
  const buy = kitOf(APP_LOOK).button("$7.99", () => {});
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(card({ title: "Expeditionary", width: 100, foot: buy }), 0, 0, 100, 200);
  const everyBox = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(everyBox)];
  const foot = everyBox(placed).find(({ node }) => node.element?.tag === "button")!;
  const told = placed.children[0]!;
  expect([foot.x, placed.width - foot.x - foot.width]).toEqual([10, 10]);
  expect(foot.y - told.y - told.height).toBeGreaterThanOrEqual(8);
});

it("is read under its title where it is not pressed", () => {
  show(card({ title: "Alpha", pictureUrl: "/art.webp" }));
  expect(surface.querySelector("button")).toBeNull();
  expect(surface.querySelector("article")!.getAttribute("aria-label")).toBe("Alpha");
});

it("is read under the name it is given, and stands its words and presses beside its picture", () => {
  const skip = vi.fn();
  const side = {
    title: "Build",
    label: "Luminary: Build",
    pictureAt: "side",
    pictureUrl: "/art.webp",
    width: 300,
  } as const;
  const button = kitOf(APP_LOOK).button("Skip", skip);
  show(column([card({ ...side, kicker: "Luminary", line: "A line", tint: "good", corner: button })]));
  const coloured = surface.querySelector("article")!;
  expect(coloured.getAttribute("aria-label")).toBe("Luminary: Build");
  expect(coloured.style.width).toBe("300px");
  expect(coloured.textContent).toBe("LUMINARYBuildSkipA line");
  coloured.querySelector("button")!.click();
  expect(skip).toHaveBeenCalledTimes(1);

  show(column([card({ ...side, line: "A line" })]));
  const plain = surface.querySelector("article")!;
  expect(plain.textContent).toBe("BuildA line");
  expect(parseFloat(plain.style.height)).toBe(80);
});

it("stands cards in rows, each as tall as the tallest beside it", () => {
  const press = () => {};
  const cards = [
    card({ title: "Tall", pictureUrl: "/art.webp", press }),
    card({ title: "Short", press }),
    card({ title: "Alone", press }),
  ];
  show(cardGrid(cards, { width: 300, across: 2, gap: 20 }));
  const [tall, short, alone] = [...surface.querySelectorAll("button")].map(({ style }) => style);
  expect([tall!.width, short!.width]).toEqual(["140px", "140px"]);
  expect(short!.height).toBe(tall!.height);
  expect(parseFloat(alone!.height)).toBeLessThan(parseFloat(tall!.height));
});

it("leaves its carved frame to the panel it stands in", () => {
  const paints = [undefined, true].map((inPanel) => card({ title: "Pack", inPanel }).paint);
  expect(paints).toEqual([APP_LOOK.surface.card.rest, APP_LOOK.surface.quiet.rest]);
});

it("hangs its corner over the picture, clear of the card's carved edge, and takes no height for it", () => {
  const cardOf = (corner?: UiNode) => card({ title: "Base", pictureUrl: "/castle.webp", width: 120, corner });
  const lock = column([], { width: 20, height: 20, element: { tag: "div", label: "Lock" } });
  const heightOf = (corner?: UiNode) => {
    show(column([cardOf(corner)]));
    return surface.querySelector("article")!.style.height;
  };
  const plain = heightOf();
  expect(heightOf(lock)).toBe(plain);
  const { left, width } = surface.querySelector<HTMLElement>('[aria-label="Lock"]')!.style;
  expect(parseFloat(left) + parseFloat(width)).toBe(100);
});

it("shows a locked picture in full colour only when asked", () => {
  const drawnPictures = (vivid?: boolean) =>
    JSON.stringify(card({ title: "Base", pictureUrl: "/castle.webp", state: "locked", vivid })).split("castle.webp")
      .length - 1;
  expect([drawnPictures(), drawnPictures(true)]).toEqual([2, 1]);
});

it("shows its picture alone when asked, and is still told by its name", () => {
  show(card({ title: "Base", pictureUrl: "/base.png", pictureOnly: true, press: () => {} }));
  const button = surface.querySelector("button")!;
  expect(button.textContent).toBe("");
  expect(button.getAttribute("aria-label")).toBe("Base");
});

it("keeps its mark out of the way of a picture shown alone, in the card's own corner", () => {
  const mark = row([], { width: 20, height: 16, key: "mark" });
  const shown = card({
    inPanel: true,
    title: "Base",
    pictureUrl: "/base.png",
    pictureSize: 52,
    pictureOnly: true,
    corner: mark,
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place({ ...shown, width: 62 }, 0, 0, 62, 72);
  const everyBox = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(everyBox)];
  const at = everyBox(placed).find(({ node }) => node.key === "mark")!;
  expect([placed.width - at.x - at.width, at.y]).toEqual([5, 10]);
});
