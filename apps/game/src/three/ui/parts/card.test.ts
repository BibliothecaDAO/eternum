import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, appViewStyle } from "../ui-kit";
import { UiLayout, type UiPlaced } from "../ui-layout";
import { APP_LOOK } from "../ui-look";
import { column, row, type UiNode, type UiText } from "../ui-node";
import { textWidth } from "../ui-type";
import { UiView } from "../ui-view";
import { LEAST } from "./whole-name";

const { card } = kitOf(APP_LOOK);

let surface: HTMLElement;
let view: UiView;

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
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
  const { chosen, off } = APP_LOOK.surface.quiet;
  const press = () => {};
  expect(card({ title: "Base", state: "locked", chosen: true, press }).paint).toEqual(chosen);
  expect(card({ title: "Base", state: "locked", press }).paint).toEqual(off);
  expect(chosen).not.toEqual(off);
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
  show(column([card({ ...side, kicker: "Luminary", line: "A line", corner: button })]));
  const coloured = surface.querySelector("article")!;
  expect(coloured.getAttribute("aria-label")).toBe("Luminary: Build");
  expect(coloured.style.width).toBe("300px");
  expect(coloured.textContent).toBe("LUMINARYBuildSkipA line");
  coloured.querySelector("button")!.click();
  expect(skip).toHaveBeenCalledTimes(1);

  const picturesIn = (node: UiNode): UiNode[] =>
    node.kind === "image" ? [node] : node.kind === "box" ? node.children.flatMap(picturesIn) : [];
  expect(picturesIn(card({ ...side, line: "A line" }))).toEqual([
    expect.objectContaining({ url: "/art.webp", fill: true, cut: 10 }),
  ]);
});

it("hangs its corner over the picture, clear of the card's edge, and takes no height for it", () => {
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

it("writes a card's name in one weight, with a line under it or none", () => {
  const nameStyle = (line?: string) => {
    const textsIn = (node: UiNode): UiText[] =>
      node.kind === "text" ? [node] : node.kind === "box" ? node.children.flatMap(textsIn) : [];
    return textsIn(card({ title: "Base", line, press: () => {} })).find(({ text }) => text === "Base")!.style;
  };
  expect(nameStyle()).toEqual(nameStyle("second row"));
});

it("keeps a long name 8 px clear of the card's rim, a step smaller where a word needs it and never under the kit's least size", () => {
  const style = APP_LOOK.type.labelStrong;
  const lettersIn = (at: UiPlaced): UiPlaced[] => (at.node.kind === "text" ? [at] : at.children.flatMap(lettersIn));
  const nameAt = (title: string, width: number) => {
    const placed = new UiLayout(
      () => ({ first: 0, held: null }),
      () => column([]),
    ).place({ ...card({ title, press: () => {} }), width }, 0, 0, width, 100);
    const [name] = lettersIn(placed);
    expect(name!.x).toBeGreaterThanOrEqual(8);
    expect(name!.x + name!.width).toBeLessThanOrEqual(width - 8);
    return { size: (name!.node as UiText).style.size, lines: name!.height / style.line };
  };
  const besideRims = (words: string, size: number) => Math.ceil(textWidth(words, { ...style, size })) + 16;

  expect(nameAt("Watchtowers", besideRims("Watchtowers", 14))).toEqual({ size: 14, lines: 1 });
  expect(nameAt("Watchtowers", besideRims("Watchtowers", 13))).toEqual({ size: 13, lines: 1 });
  expect(nameAt("Watchtowers", 40).size).toBe(LEAST);
  expect(nameAt("Tall Towers", besideRims("Tall Towers", 14) - 6)).toEqual({ size: 14, lines: 2 });
});

it("tells a name broken between its letters from one whole on its lines", () => {
  const cutOn = (title: string, width: number) => {
    show(row([card({ title, width, press: () => {} })], { width }));
    return [...surface.querySelectorAll("[data-cut-words]")].map((words) => words.textContent);
  };
  const besideRims = (words: string, size: number) =>
    Math.ceil(textWidth(words, { ...APP_LOOK.type.labelStrong, size })) + 16;

  expect(cutOn("Watchtowers", besideRims("Watchtowers", LEAST))).toEqual([]);
  expect(cutOn("Watchtowers", besideRims("Watchtowers", LEAST) - 4)).toEqual(["Watchtowers"]);
  expect(cutOn("Tall Towers", besideRims("Towers", LEAST))).toEqual([]);
});
