import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sheetsSteppedBack } from "@/testing/sheet-history";

import { button, TYPE, VIEW_STYLE } from "./ui-kit";
import { APP_LOOK } from "./ui-look";
import { column, stack, text, type UiNode } from "./ui-node";
import { UiView } from "./ui-view";
import { overPage, windowsOf } from "./ui-window";

const PAGE = { width: 1000, height: 600, phone: false };
const INK = [1, 1, 1, 1] as const;
const { frame } = windowsOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;
let open: string[];

const buttonNamed = (name: string) =>
  [...surface.querySelectorAll("button")].find(
    (one) => one.getAttribute("aria-label") === name || one.textContent === name,
  )!;
const dialog = (name: string) => surface.querySelector<HTMLElement>(`[role="dialog"][aria-label="${name}"]`);
const pressKey = (key: string) =>
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const close = (name: string) => {
  open = open.filter((one) => one !== name);
  show();
};
const windowNamed = (name: string, bodyHeight = 100): UiNode =>
  overPage(
    PAGE,
    frame({
      title: name,
      closing: { label: `Close ${name}`, iconUrl: "/close.png", close: () => close(name) },
      width: 400,
      maxHeight: 500,
      body: [column([text(`${name} body`, TYPE.body, INK)], { height: bodyHeight })],
      actions: [button(`Send ${name}`, () => {})],
    }),
    () => close(name),
  );
const pageBehind = () =>
  column([button("Open", () => {}), column([column([], { height: 3000 })], { key: "page", height: 300, scroll: {} })], {
    width: PAGE.width,
    height: PAGE.height,
  });
const show = (bodyHeight?: number) =>
  view.show(() => stack([pageBehind(), ...open.map((name) => windowNamed(name, bodyHeight))], PAGE));
const openWindow = (name: string, bodyHeight?: number) => {
  open = [...open, name];
  show(bodyHeight);
};

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  open = [];
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
  show();
});

afterEach(async () => {
  view.dispose();
  surface.remove();
  vi.restoreAllMocks();
  await sheetsSteppedBack();
});

it("takes the page behind out of reach while a window stands, and gives the focus back once it closes", () => {
  const opener = buttonNamed("Open");
  opener.focus();
  openWindow("Oath");
  expect(opener.closest("[inert]")).not.toBeNull();
  expect(document.activeElement).toBe(dialog("Oath"));
  close("Oath");
  expect(opener.closest("[inert]")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it("marks each window as an open sheet, so the map's labels and camera keep clear of it", () => {
  openWindow("Menu");
  openWindow("Army");
  const sheets = [...surface.querySelectorAll("[data-kit-sheet]")].map((sheet) => sheet.getAttribute("aria-label"));
  expect(sheets).toEqual(["Menu", "Army"]);
});

it("closes on Escape and on a press beside it, and stays on a press inside it", () => {
  openWindow("Oath");
  dialog("Oath")!.click();
  expect(open).toEqual(["Oath"]);
  dialog("Oath")!.parentElement!.click();
  expect(open).toEqual([]);
  openWindow("Oath");
  pressKey("Escape");
  expect(open).toEqual([]);
});

it("stays when a press begun inside it, to select a text, ends beside it", () => {
  openWindow("Oath");
  dialog("Oath")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  dialog("Oath")!.parentElement!.click();
  expect(open).toEqual(["Oath"]);
});

it("goes round the window's own controls with Tab", () => {
  openWindow("Oath");
  buttonNamed("Send Oath").focus();
  pressKey("Tab");
  expect(document.activeElement).toBe(buttonNamed("Close Oath"));
});

it("closes only the question that stands over a window, then the window", () => {
  openWindow("Below");
  openWindow("Above");
  expect(dialog("Below")!.closest("[inert]")).not.toBeNull();
  pressKey("Escape");
  expect(open).toEqual(["Below"]);
  expect(dialog("Below")!.closest("[inert]")).toBeNull();
  pressKey("Escape");
  expect(open).toEqual([]);
});

it("closes on a drag down of its head by a finger, and not by a mouse", () => {
  openWindow("Oath");
  const head = buttonNamed("Close Oath").parentElement!;
  const drag = (pointerType: string) => {
    const at = (type: string, clientY: number) =>
      head.dispatchEvent(
        Object.assign(new MouseEvent(type, { clientY, bubbles: true }), { pointerId: 1, pointerType }),
      );
    at("pointerdown", 10);
    at("pointermove", 40);
    at("pointermove", 90);
    at("pointerup", 90);
  };
  drag("mouse");
  expect(open).toEqual(["Oath"]);
  drag("touch");
  expect(open).toEqual([]);
});

it("keeps a long window's head and foot in view, and scrolls its body, not the page behind", () => {
  openWindow("Oath", 2000);
  const box = dialog("Oath")!;
  expect(box.style.height).toBe("500px");
  const send = buttonNamed("Send Oath");
  expect(parseFloat(send.style.top) + parseFloat(send.style.height)).toBeLessThanOrEqual(500);
  surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 200, clientX: 500, clientY: 300, cancelable: true }));
  view.advance(10);
  expect([...surface.querySelectorAll<HTMLElement>("[style*='translateY']")].map((one) => one.style.transform)).toEqual(
    ["translateY(0px)", "translateY(-200px)"],
  );
});

it("closes a list that asks for it on a press outside it, and leaves its opener's press to its opener", () => {
  const close = vi.fn();
  const opener = { tag: "button", label: "Places", attributes: { "aria-expanded": "true" } } as const;
  const list = { tag: "div", label: "List", layer: { modal: false, close, closesOutside: true } } as const;
  view.show(() =>
    column([
      column([], { height: 40, element: opener }),
      column([button("First", () => {})], { element: list }),
      button("Elsewhere", () => {}),
    ]),
  );
  const pressDown = (name: string) => buttonNamed(name).dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  pressDown("First");
  pressDown("Places");
  expect(close).not.toHaveBeenCalled();
  pressDown("Elsewhere");
  expect(close).toHaveBeenCalledOnce();
});

it("moves the buttons that do not fit to a second line, inside the window", () => {
  const names = ["Fill the relics", "Climb the tower", "Let the army go"];
  const actions = names.map((name) => button(name, () => {}));
  view.show(() => overPage(PAGE, frame({ title: "Army", width: 330, maxHeight: 500, body: [], actions })));
  const pageLeft = (element: HTMLElement): number =>
    element === surface ? 0 : parseFloat(element.style.left || "0") + pageLeft(element.parentElement!);
  const rights = names.map((name) => pageLeft(buttonNamed(name)) + parseFloat(buttonNamed(name).style.width));
  expect(Math.max(...rights)).toBeLessThanOrEqual(pageLeft(dialog("Army")!) + 330);
  expect(new Set(names.map((name) => buttonNamed(name).style.top)).size).toBeGreaterThan(1);
});

it("a button is named by its word alone, and what it shows after it is its description", () => {
  view.show(() =>
    stack([button("Attack", () => {}, { end: text("30", TYPE.label, INK), endWords: "Costs thirty" })], PAGE),
  );
  const drawn = surface.querySelector("button")!;
  expect([drawn.getAttribute("aria-label"), drawn.getAttribute("aria-description")]).toEqual([
    "Attack",
    "Costs thirty",
  ]);
});

it("answers to another name than its title when it is given one", () => {
  view.show(() => overPage(PAGE, frame({ title: "Day 12 of 14", label: "Today", maxHeight: 500, body: [] })));
  expect(dialog("Today")!.querySelector("h2")!.textContent).toBe("Day 12 of 14");
  expect(dialog("Day 12 of 14")).toBeNull();
});
