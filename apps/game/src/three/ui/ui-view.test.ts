import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { iconButton, kitOf, button, panel, price, TYPE, appViewStyle } from "./ui-kit";
import { UiLayout } from "./ui-layout";
import { APP_LOOK } from "./ui-look";
import {
  column,
  colorOf,
  image,
  input,
  row,
  stack,
  text,
  type UiColor,
  type UiMove,
  type UiNode,
  type UiStanding,
  type UiPaint,
} from "./ui-node";
import { tileOf } from "./ui-tile";
import { textLines, textWidth } from "./ui-type";
import { type UiPainter, UiView } from "./ui-view";

const { sizeRow, frame, paragraph, list } = kitOf(APP_LOOK);

const INK = [1, 1, 1, 1] as const;
const VISIBLE_ROWS = 10;

let view: UiView;
let surface: HTMLElement;

const twins = () => [...surface.querySelectorAll<HTMLElement>("ol > li")];
const places = () => twins().map((twin) => Number(twin.getAttribute("aria-posinset")));
const wheel = (deltaY: number) => {
  surface.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: 20, clientY: 20, cancelable: true }));
  view.advance(10);
};
const rowHeight = () => parseFloat(twins()[0]!.style.height);
const pinnedBy = () => surface.querySelector<HTMLElement>("[data-own]")!.style.transform;
const showPlayers = (count: number, own: number | null, stands?: UiStanding) =>
  view.show(() =>
    column([
      list({
        key: "players",
        entries: Array.from({ length: count }, (_, index) => ({ index, own: index === own })),
        isOwn: ({ own: mine }) => mine,
        figuresOf: ({ index }) => [{ iconUrl: "/glory.png", value: String(index), label: "" }],
        rowOf: ({ index }) => ({
          key: `player-${index}`,
          title: `Player ${index}`,
          press: () => {},
        }),
        visibleRows: VISIBLE_ROWS,
        stands,
      }),
    ]),
  );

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

it("stands a part for each panel, named by its title, where presses, the camera and the playtests find it", () => {
  view.show(() => column([panel({ title: "Stores", body: [text("Wheat", TYPE.label, INK)] })]));
  const part = surface.querySelector<HTMLElement>("[data-hud-part]")!;
  expect(part.getAttribute("aria-label")).toBe("Stores");
  expect(part.style.pointerEvents).toBe("auto");
});

it("builds only the rows of a long list near the view, and says how many there are", () => {
  showPlayers(1_000, null);
  expect(places()).toEqual(Array.from({ length: 19 }, (_, index) => index + 1));
  expect(twins()[0]!.getAttribute("aria-setsize")).toBe("1000");
});

it("brings the last row into place when the list is scrolled to its end, and the first back at its top", () => {
  showPlayers(1_000, null);
  wheel(1_000_000);
  expect(twins().at(-1)!.textContent).toContain("Player 999");
  expect(places()).not.toContain(1);
  wheel(-1_000_000);
  expect(twins()[0]!.textContent).toContain("Player 0");
  expect(places()).not.toContain(1_000);
});

it("tells where a list stands as the player scrolls it, and opens it there again", () => {
  let left = 0;
  const kept = () => ({ at: left, moved: (offset: number) => (left = offset) });
  showPlayers(1_000, null, kept());
  wheel(500 * rowHeight());
  expect(left).toBe(500 * rowHeight());
  view.show(() => column([]));
  showPlayers(1_000, null, kept());
  expect(places()).toContain(501);
  expect(places()).not.toContain(1);
});

it("holds the player's own row at the list's edge until its place is in view", () => {
  showPlayers(100, 50);
  expect(pinnedBy()).toBe(`translateY(${-(51 - VISIBLE_ROWS) * rowHeight()}px)`);
  wheel(46 * rowHeight());
  expect(pinnedBy()).toBe("translateY(0px)");
  wheel(1_000_000);
  expect(pinnedBy()).toBe(`translateY(${(100 - VISIBLE_ROWS - 50) * rowHeight()}px)`);
  const onTop = twins().filter((twin) => twin.style.zIndex !== "");
  expect(onTop.map((twin) => twin.textContent)).toEqual([expect.stringContaining("Player 50")]);
});

it.each([
  { by: "the keyboard", ring: true },
  { by: "a mouse, with no ring", ring: false },
])("keeps the player's own row and the row focused by $by wherever the list stands", ({ ring }) => {
  showPlayers(1_000, 500);
  const focused = twins()[2]!.querySelector("button")!;
  vi.spyOn(focused, "matches").mockReturnValue(ring);
  focused.focus();
  wheel(400);
  wheel(1_000_000);
  expect(places()).toContain(501);
  expect(surface.querySelector("[data-own]")!.textContent).toContain("Player 500");
  expect(document.activeElement).toBe(focused);
  expect(focused.closest("li")!.getAttribute("aria-posinset")).toBe("3");
});

it("takes presses on a button only while it is neither disabled nor busy", () => {
  const pressed: string[] = [];
  view.show(() =>
    column([
      button("Send", () => pressed.push("send")),
      button("Buy", () => pressed.push("buy"), { disabled: true }),
      button("Pay", () => pressed.push("pay"), { busy: "Paying" }),
    ]),
  );
  const buttons = [...surface.querySelectorAll("button")];
  for (const each of buttons) each.click();
  expect(pressed).toEqual(["send"]);
  expect(buttons.map((each) => [each.textContent, each.disabled, each.getAttribute("aria-busy")])).toEqual([
    ["Send", false, null],
    ["Buy", true, null],
    ["Paying", true, "true"],
  ]);
});

it("cuts what it says and takes presses on where it cuts what it draws", () => {
  const wide = column([button("Far", () => {}, {})], { width: 300, height: 40 });
  view.show(() => row([column([wide], { width: 80, height: 40, clipped: true })], { align: "start" }));
  const cut = surface.querySelector("button")!.parentElement!;
  expect([cut.style.overflow, cut.style.width, cut.style.pointerEvents]).toEqual(["clip", "80px", "none"]);
});

const drawn = async (node: UiNode) => {
  const lines: { line: string; x: number }[] = [];
  const pictures: { width: number; height: number }[] = [];
  const painter: UiPainter = {
    hasAllOf: () => true,
    plate: () => {},
    burst: () => {},
    ring: () => {},
    moved: (_by, draw) => draw(),
    line: (x, _y, line) => lines.push({ line, x }),
    image: (_x, _y, { width, height }) => pictures.push({ width, height }),
  };
  view.show(() => row([node], { align: "start" }));
  await vi.waitFor(() => {
    view.draw(painter);
    expect(lines.length + pictures.length).toBeGreaterThan(0);
  });
  return { lines, pictures };
};

it("draws a title in the smaller letters its room asks for", async () => {
  const title = text("Seven wide words here", TYPE.heading, INK, { lines: 1, shrink: true, leastSize: 6 });
  const { lines } = await drawn(row([title], { width: 100 }));
  expect(lines[0]!.line).toBe("Seven wide words here");
});

it("prints the main action, icons and price in dark ink on gold and draws it pressed only while held", async () => {
  const { rest, hover } = APP_LOOK.surface.primary;
  const end = price({ amounts: [{ value: "840", label: "Grain", iconUrl: "/grain.webp" }] });
  const action = button("Play", () => {}, { kind: "primary", iconUrl: "/sword.webp", end });
  view.show(() => column([action, end], { align: "start" }));
  const inks: (UiColor | undefined)[] = [];
  const plates: (string | undefined)[] = [];
  const draw = () => {
    inks.length = plates.length = 0;
    view.draw({
      ...NOTHING_DRAWN,
      plate: (_x, _y, _width, _height, { rendered }) => void plates.push(rendered?.url),
      line: (_x, _y, _line, { color }) => void inks.push(color),
      image: (_x, _y, _node, _clip, ink) => void inks.push(ink),
    });
  };
  await vi.waitFor(() => {
    draw();
    const dark = colorOf(APP_LOOK.skin.letters.onGold!.ink);
    expect(inks).toEqual([dark, dark, dark, dark, undefined, APP_LOOK.tone.gold]);
  });
  const face = surface.querySelector("button")!;
  const point = (type: string) =>
    face.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { pointerId: 1, pointerType: "mouse" }));
  const drawnAfter = (type: string) => {
    point(type);
    draw();
    return [...plates];
  };
  expect(plates[0]).toBe(rest.rendered!.url);
  expect(drawnAfter("pointermove")).toContain(hover.rendered!.url);
  expect(drawnAfter("pointerdown")).toContain(rest.pressed!.rendered!.url);
  expect(drawnAfter("pointerup")).toContain(hover.rendered!.url);
});

it("centres each line of a text in its own width", async () => {
  const { lines } = await drawn(text("Hi there", TYPE.label, INK, { align: "center", width: 300 }));
  expect(lines).toEqual([{ line: "Hi there", x: (300 - textWidth("Hi there", TYPE.label)) / 2 }]);
});

it("spaces letters apart", () => {
  const spaced = { ...TYPE.label, spacing: 2 };
  expect(textWidth("Realm", spaced)).toBe(textWidth("Realm", TYPE.label) + 10);
});

it("gives a narrow button's sides to its word before cutting it", async () => {
  const label = "Thirteen long";
  const width = Math.ceil(textWidth(label, TYPE.control)) + 18;
  const { lines } = await drawn(row([button(label, () => {}, { grow: 1 })], { width }));
  expect(lines.map(({ line }) => line)).toEqual([label]);
});

it("makes a button with an address a link", () => {
  view.show(() => button("Linked", () => {}, { href: "/referrals" }));
  expect(surface.querySelector("a")!.getAttribute("href")).toBe("/referrals");
});

it("holds a button until what it sent settles, and says its press", async () => {
  view.dispose();
  const voices: (string | undefined)[] = [];
  view = new UiView(surface, { ...appViewStyle(), onVoice: (voice) => voices.push(voice) });
  let settle = () => {};
  let sent = 0;
  const send = () => {
    sent += 1;
    return new Promise<void>((done) => (settle = done));
  };
  view.show(() => row([button("Send", send, {})]));
  const shown = () => surface.querySelector("button")!;
  shown().click();
  shown().click();
  expect([sent, voices, shown().disabled, shown().getAttribute("aria-busy")]).toEqual([1, ["click"], true, "true"]);
  settle();
  await vi.waitFor(() => expect(shown().disabled).toBe(false));
  shown().click();
  expect(sent).toBe(2);
});

it("shows a tip given as words", () => {
  view.show(() => row([column([], { width: 40, height: 40, element: { tag: "span", tip: "Wood in store" } })]));
  expect(surface.querySelector('[role="tooltip"]')!.textContent).toBe("Wood in store");
});

it("keeps a tip that is only said out of the way of presses, in one pixel of its own part", () => {
  view.show(() =>
    row([column([], { width: 40, height: 40, offset: [90, 30], element: { tag: "section", tip: "Wood in store" } })]),
  );
  const tip = surface.querySelector<HTMLElement>('[role="tooltip"]')!;
  const { style, parentElement } = tip.parentElement!;
  expect(parentElement!.localName).toBe("section");
  expect([style.left, style.top, style.width, style.height, style.overflow]).toEqual([
    "0px",
    "0px",
    "1px",
    "1px",
    "clip",
  ]);
  expect([style.pointerEvents, tip.style.pointerEvents]).toEqual(["none", "none"]);
});

const pointer = (type: string, target: Element, clientX: number, clientY: number, pointerType = "mouse") =>
  target.dispatchEvent(
    Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }), {
      pointerId: 1,
      pointerType,
    }),
  );

it("says when a tip opens and when it closes, once each, so what it reads can be followed meanwhile", () => {
  const turns: boolean[] = [];
  view.dispose();
  view = new UiView(surface, { ...appViewStyle(), tipTurned: (isOpen) => turns.push(isOpen) });
  const stock = (tip?: string) => column([], { width: 40, height: 40, element: { tag: "span", tip } });
  view.show(() => row([stock("Wood 10,012"), stock("Wheat 1,771"), stock()]));
  const [wood, wheat, bare] = [...surface.querySelectorAll("span")].filter((mark) => mark.style.width === "40px");
  pointer("pointermove", wood!, 20, 20);
  pointer("pointermove", wheat!, 60, 20);
  expect(turns).toEqual([true]);
  pointer("pointermove", bare!, 100, 20);
  expect(turns).toEqual([true, false]);
});

it.each([
  { when: "at rest", wheeled: 0 },
  { when: "while its rows glide", wheeled: 60 },
])(
  "rests a section opened $when, taller than its rows, with its title clear of their faded edge",
  async ({ wheeled }) => {
    let opened = "";
    const section = (title: string) =>
      kitOf(APP_LOOK).paneLine({
        title,
        lead: column([], { width: 26 }),
        fold: {
          open: opened === title,
          toggle: () => ((opened = title), show()),
          body: () => [column([], { height: 500 })],
        },
      });
    const show = () =>
      view.show(() =>
        column([
          column([...["First", "Second", "Third"].map(section), column([], { height: 400 })], {
            height: 200,
            scroll: {},
          }),
        ]),
      );
    const second = () => [...surface.querySelectorAll("button")].find((line) => line.textContent!.includes("Second"))!;
    show();
    surface.dispatchEvent(new WheelEvent("wheel", { deltaY: wheeled, clientX: 20, clientY: 20, cancelable: true }));
    view.advance(0.02);
    second().click();
    expect(second().getAttribute("aria-expanded")).toBe("true");
    view.advance(10);
    let clearBy = Number.NaN;
    await vi.waitFor(() => {
      view.draw({
        ...NOTHING_DRAWN,
        line: (_x, y, said, _node, clip) =>
          void (said === "Second" && (clearBy = y - (clip.fade!.from + clip.fade!.before))),
      });
      expect(clearBy).not.toBeNaN();
    });
    expect(clearBy).toBeGreaterThanOrEqual(0);
  },
);

it("lets a tip go when what it stands on loses it or leaves", () => {
  const turns: boolean[] = [];
  view.dispose();
  view = new UiView(surface, { ...appViewStyle(), tipTurned: (isOpen) => turns.push(isOpen) });
  const show = (tip?: string) =>
    view.show(() => row([column([], { width: 40, height: 40, element: { tag: "span", tip } })]));
  const point = () =>
    pointer("pointermove", [...surface.querySelectorAll("span")].find((mark) => mark.style.width === "40px")!, 20, 20);
  show("Wood 10,012");
  point();
  show();
  expect(turns).toEqual([true, false]);
  pointer("pointerleave", surface, 0, 0);
  show("Wood 10,012");
  point();
  view.show(() => row([]));
  expect(turns).toEqual([true, false, true, false]);
});

it("opens a tip under a hanging mark, clear of the counter above it", () => {
  const tip = column([], { width: 60, height: 20, paint: { fill: INK } });
  const mark = column([], { width: 40, height: 40, offset: [0, 100], element: { tag: "span", tip } });
  view.show(() => stack([mark]));
  pointer("pointermove", surface.querySelector("span")!, 20, 120);
  const tops: number[] = [];
  view.draw({ ...NOTHING_DRAWN, plate: (_x, y) => tops.push(y) });
  expect(tops).toEqual([148]);
});

it("makes a tip card no taller than its words need at the card's own width", () => {
  const words = "Its troops leave with the army at nightfall";
  const heights: number[] = [];
  const painter: UiPainter = {
    hasAllOf: () => true,
    moved: (_by, draw) => draw(),
    plate: (_x, _y, _width, height) => heights.push(height),
    burst: () => {},
    ring: () => {},
    line: () => {},
    image: () => {},
  };
  const card = column([text(words, TYPE.label, INK)], { width: textWidth(words, TYPE.label), paint: { fill: INK } });
  view.show(() => row([column([], { width: 40, height: 40, element: { tag: "span", tip: card } })]));
  pointer("pointermove", surface.querySelector("span")!, 20, 20);
  view.draw(painter);
  expect(heights).toEqual([TYPE.label.line]);
});

it("opens a tip on a press of what only tells, and never on a press of what acts or of a part inside it", () => {
  let drawn = 0;
  const painter: UiPainter = {
    hasAllOf: () => true,
    moved: (_by, draw) => draw(),
    plate: () => (drawn += 1),
    burst: () => {},
    ring: () => {},
    line: () => {},
    image: () => {},
  };
  const tip = column([], { width: 60, height: 20, paint: { fill: INK } });
  const part = (tag: "button" | "span", press?: () => void) =>
    column([], { width: 40, height: 40, element: { tag, press, tip } });
  view.show(() => row([part("button", () => {}), part("span")]));
  surface.querySelector("button")!.click();
  view.draw(painter);
  expect(drawn).toBe(0);
  const shownOn = () => [...surface.querySelectorAll("[data-tip-shown]")].map(({ tagName }) => tagName);
  expect(shownOn()).toEqual([]);
  surface.querySelector("span")!.click();
  view.draw(painter);
  expect(drawn).toBe(1);
  expect(shownOn()).toEqual(["SPAN"]);
  surface.querySelector("span")!.click();
  view.draw(painter);
  expect(shownOn()).toEqual([]);

  const press = vi.fn();
  view.show(() => column([part("span")], { element: { tag: "button", press } }));
  surface.querySelector<HTMLElement>("button span")!.click();
  view.draw(painter);
  expect(press).toHaveBeenCalledTimes(1);
  expect(shownOn()).toEqual([]);
});

it("keeps a mark and its number on one line, and breaks a word longer than the line", () => {
  const short = textWidth("Refill ×1", TYPE.label);
  expect(textLines("Refill ×10", TYPE.label, short)).toEqual(["Refill", "×10"]);
  expect(textLines("one/two", TYPE.label, textWidth("one/t", TYPE.label))).toEqual(["one/", "two"]);
});

it("breaks a line after the dot between two facts, never before it", () => {
  const breaksAt = (room: string) =>
    textLines("4 skins to keep · Knights wear it", TYPE.label, textWidth(room, TYPE.label));
  expect(breaksAt("4 skins to keep ·")).toEqual(["4 skins to keep ·", "Knights wear it"]);
  expect(breaksAt("4 skins to keep")).toEqual(["4 skins to", "keep · Knights", "wear it"]);
});

it("breaks a word wider than its line between letters, and loses none of them", () => {
  const address = `0x${"4a7c".repeat(16)}`;
  const lines = textLines(address, TYPE.label, textWidth(address.slice(0, 20), TYPE.label));
  expect([lines.length > 1, lines.join("")]).toEqual([true, address]);
});

it("draws what a view holds where the view stands, its named parts with it, and nothing while it answers none", () => {
  let at: UiMove | null = { x: 30, y: 20, scale: 2, strength: 0.5 };
  const moves: unknown[] = [];
  const lines: string[] = [];
  const painter: UiPainter = {
    hasAllOf: () => true,
    moved: (by, draw) => (moves.push(by), draw()),
    plate: () => {},
    burst: () => {},
    ring: () => {},
    line: (_x, _y, line) => lines.push(line),
    image: () => {},
  };
  view.show(() =>
    column([
      column([column([text("Keep", TYPE.label, INK)], { element: { tag: "div", label: "Label" } })], {
        view: () => at,
        untouched: true,
        offset: [10, 0],
      }),
    ]),
  );
  return Promise.resolve().then(() => {
    view.draw(painter);
    const label = surface.querySelector<HTMLElement>('[aria-label="Label"]')!;
    const content = label.parentElement!;
    expect(moves).toEqual([{ x: 20, y: 20, scale: 2, strength: 0.5 }]);
    expect(content.style.transform).toBe("translate(30px,20px) scale(2)");
    expect(label.style.pointerEvents).toBe("none");
    at = null;
    lines.length = 0;
    view.draw(painter);
    expect([moves.length, lines, content.style.display]).toEqual([1, [], "none"]);
  });
});

it("hands a drag both ways and the wheel to the part that asks, and spares it the click that ends a drag", () => {
  const press = vi.fn();
  const moved = vi.fn();
  const wheeled = vi.fn();
  view.show(() =>
    column([
      column([button("Mark", press)], { element: { tag: "div", label: "Map", drag: () => moved, wheel: wheeled } }),
    ]),
  );
  const mark = surface.querySelector("button")!;
  pointer("pointerdown", mark, 100, 100);
  pointer("pointermove", mark, 103, 100);
  expect(moved).not.toHaveBeenCalled();
  pointer("pointermove", mark, 80, 130);
  pointer("pointerup", mark, 80, 130);
  pointer("click", mark, 80, 130);
  expect(moved.mock.calls).toEqual([[-20, 30]]);
  expect(press).not.toHaveBeenCalled();
  mark.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true }));
  expect(wheeled.mock.calls).toEqual([[40]]);
});

it("lets a press on a link off the site say what happens, and the browser follow one with no press", () => {
  const press = vi.fn();
  const link = (key: string, given?: () => void) =>
    row([text(key, TYPE.label, INK)], { key, element: { tag: "a", href: "https://discord.gg/realms", press: given } });
  view.show(() => column([link("asked", press), link("plain")]));
  const followed = [...surface.querySelectorAll("a")].map((each) =>
    each.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })),
  );
  expect(press).toHaveBeenCalledOnce();
  expect(followed).toEqual([false, true]);
});

it.each([
  { top: 0, foot: 34, head: 47 },
  { top: 40, foot: 34, head: 7 },
  { top: 60, foot: 34, head: 0 },
])("tells a screen how far a phone's notch and home bar reach into it: $head px at its top from $top", (at) => {
  vi.spyOn(window, "getComputedStyle").mockReturnValue({ paddingTop: "47px", paddingBottom: "34px" } as never);
  const page = document.body.appendChild(document.createElement("div"));
  vi.spyOn(page, "getBoundingClientRect").mockReturnValue({ top: at.top, bottom: window.innerHeight } as DOMRect);
  const told: number[][] = [];
  const screen = new UiView(page, appViewStyle());
  screen.show((_width, _height, foot, head) => {
    told.push([foot, head]);
    return column([]);
  });
  screen.dispose();
  page.remove();
  vi.restoreAllMocks();
  expect(told.at(-1)).toEqual([at.foot, at.head]);
});

it("lets a press through an untouched box onto what lies under it, however many boxes with no element stand between", () => {
  const under = vi.fn();
  const size = { width: 80, height: 40 };
  const cover = stack([text("5,000", TYPE.label, INK)], { ...size, element: { tag: "div", label: "Cover" } });
  const pressAt = (over: UiNode) => {
    view.show(() => stack([column([], { ...size, element: { tag: "button", press: under } }), over], size));
    [...surface.querySelectorAll<HTMLElement>("[data-ui-twins] *")]
      .findLast(({ style }) => style.pointerEvents === "auto" && parseFloat(style.width) === size.width)!
      .click();
    return under.mock.calls.length;
  };
  expect(pressAt(stack([cover], size))).toBe(0);
  expect(pressAt(stack([cover], { ...size, untouched: true }))).toBe(1);
  expect(pressAt(stack([stack([cover], size)], { ...size, untouched: true }))).toBe(2);
});

it("lets a press through a part that draws nothing and does nothing, and keeps one on what it draws or answers", () => {
  const size = { width: 80, height: 40 };
  const named = (label: string, more: object = {}) => ({ ...size, element: { tag: "div" as const, label, ...more } });
  const mark = image("/mark.png", 20);
  view.show(() =>
    column([
      column([], named("Empty column")),
      column([button("Send", () => {})], named("Round a button")),
      column([], { ...named("Plate"), paint: { fill: INK } }),
      column([mark], named("Round a picture")),
      column([text("Wheat", TYPE.label, INK)], named("Round words")),
      column([column([text("Wheat", TYPE.label, INK)], { untouched: true })], named("Round untouched words")),
      column([row([column([], { ...size, paint: { fill: INK } })])], named("Round a plate")),
      column([], named("Tells", { tip: "Wood" })),
      column([], named("Drags", { dragDown: () => {} })),
      column([], named("Off", { tag: "button", attributes: { disabled: "" } })),
      column([], named("Waits", { tag: "a", attributes: { "aria-busy": "true" } })),
    ]),
  );
  const takes = (label: string) =>
    surface.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.style.pointerEvents === "auto";
  expect(["Empty column", "Round a button", "Round untouched words"].map(takes)).toEqual([false, false, false]);
  const taking = ["Plate", "Round a picture", "Round words", "Round a plate", "Tells", "Drags", "Off", "Waits"];
  expect(taking.filter(takes)).toEqual(taking);
  expect(surface.querySelector("button")!.style.pointerEvents).toBe("auto");
});

it("takes presses inside the eight edges of the painted tile", () => {
  const paint = { rendered: tileOf({ face: "stone" }, "rest") };
  const element = { tag: "button", label: "Shop", press: () => {} } as const;
  view.show(() => row([column([], { width: 120, height: 60, paint, element })], { align: "start" }));
  expect(surface.querySelector("button")!.style.clipPath.replaceAll(", ", ",")).toBe(
    "polygon(5px 0px,115px 0px,120px 5px,120px 55px,115px 60px,5px 60px,0px 55px,0px 5px)",
  );
});

it("lets a sinking button fall with its word at once and rise again", async () => {
  const paint: UiPaint = { sinks: 4, pressed: {} };
  const element = { tag: "button", label: "Play", press: () => {} } as const;
  const word = text("Play", TYPE.label, INK);
  view.show(() => row([column([word], { width: 120, height: 40, paint, element })], { align: "start" }));
  const wordTop = () => {
    let top: number | undefined;
    view.draw({ ...NOTHING_DRAWN, line: (_x, y) => void (top = y) });
    return top;
  };
  await vi.waitFor(() => expect(wordTop()).toBeDefined());
  const rest = wordTop()!;
  const point = (type: string) =>
    surface
      .querySelector("button")!
      .dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { pointerId: 1, pointerType: "mouse" }));
  point("pointerdown");
  expect(wordTop()).toBe(rest + 4);
  point("pointerup");
  await vi.waitFor(() => expect(wordTop()).toBe(rest));
});

it("keeps a long tip inside a page narrower than the tip's widest", () => {
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    (words) => column([text(words, TYPE.label, INK)]),
    344,
  ).place(column([], { element: { tag: "span", tip: "Open slot ".repeat(20) } }), 0, 0, 40, 40);
  expect(placed.tip!.width).toBeLessThanOrEqual(344);
  expect(placed.tip!.children[0]!.lines.length).toBeGreaterThan(1);
});

it("keeps a card made wider than the page within the tip's widest", () => {
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    (words) => column([text(words, TYPE.label, INK)]),
    344,
  ).place(column([], { element: { tag: "span", tip: column([], { width: 400, height: 20 }) } }), 0, 0, 40, 40);
  expect(placed.tip!.width).toBe(344);
});

it("never starts a line with the number that ends a phrase", () => {
  const width = textWidth("Eleven riders came · Camp", TYPE.label);
  expect(textLines("Eleven riders came · Camp 7", TYPE.label, width)).toEqual(["Eleven riders came ·", "Camp 7"]);
});

it("keeps a chat on its newest line, says when the reader leaves it or comes back, and shows a line it calls", async () => {
  const moved = vi.fn();
  const LINE = 20;
  const show = (count: number, called?: { line: number; when: string }) =>
    view.show(() =>
      column([
        column(
          Array.from({ length: count }, (_, line) =>
            column([text(`Line ${line}`, TYPE.label, INK)], {
              key: `line-${line}`,
              height: LINE,
              element: { tag: "li", showWhen: called?.line === line ? called.when : undefined },
            }),
          ),
          { height: 100, scroll: { latest: { moved } }, element: { tag: "ul" } },
        ),
      ]),
    );
  const topOf = (line: number) => {
    let top = Number.NaN;
    const note = (_x: number, y: number, said: string) => void (said === `Line ${line}` && (top = y));
    view.draw({
      plate: () => {},
      ring: () => {},
      burst: () => {},
      hasAllOf: () => true,
      moved: (_by, draw) => draw(),
      image: () => {},
      line: note,
    });
    return top;
  };
  const isSeen = (line: number) => topOf(line) >= 0 && topOf(line) < 100;

  show(30);
  await vi.waitFor(() => expect([isSeen(29), isSeen(0)]).toEqual([true, false]));
  show(31);
  expect(isSeen(30)).toBe(true);
  expect(moved).not.toHaveBeenCalled();

  wheel(-200);
  expect(moved.mock.calls).toEqual([[false]]);
  const read = topOf(18);
  expect(read).toBeGreaterThan(0);
  show(32);
  expect([topOf(18), isSeen(31)]).toEqual([read, false]);

  const focused = document.activeElement;
  show(32, { line: 2, when: "1" });
  view.advance(10);
  expect([isSeen(2), document.activeElement === focused]).toEqual([true, true]);
  wheel(1_000_000);
  expect(moved.mock.calls.at(-1)).toEqual([true]);
  show(32, { line: 2, when: "1" });
  expect(isSeen(31)).toBe(true);
  show(32, { line: 2, when: "2" });
  view.advance(10);
  expect(isSeen(2)).toBe(true);

  const FADED = { top: 20, foot: 12 };
  expect(topOf(2)).toBeGreaterThanOrEqual(FADED.top);
  show(32, { line: 12, when: "3" });
  view.advance(10);
  expect(topOf(12) + LINE).toBeLessThanOrEqual(100 - FADED.foot);
  expect(topOf(12)).toBeGreaterThanOrEqual(FADED.top);
});

it("fades a list's own marks at each end that hides something, and at no other", () => {
  let ends: string[] = [];
  const painter: UiPainter = {
    ...NOTHING_DRAWN,
    image: (_x, _y, _node, { fade }) => {
      if (fade) ends.push(`${fade.before > 0 ? "top" : ""}${fade.after > 0 ? "foot" : ""}`);
    },
  };
  const endsFaded = () => {
    ends = [];
    view.draw(painter);
    return [...new Set(ends)];
  };
  showPlayers(30, null);
  expect(endsFaded()).toEqual(["foot"]);
  wheel(100);
  expect(endsFaded()).toEqual(["topfoot"]);
  wheel(100_000);
  expect(endsFaded()).toEqual(["top"]);
});

it("traces the pointed rim alone when a pennant gets keyboard focus", () => {
  view.show(() => panel({ face: "pennant", label: "Tool", width: 100, height: 86, press: () => {}, body: [] }));
  const tool = surface.querySelector("button")!;
  vi.spyOn(tool, "matches").mockReturnValue(true);
  tool.focus();
  const marks: UiPaint[] = [];
  view.draw({
    ...NOTHING_DRAWN,
    plate: (_x, _y, _w, _h, paint) => {
      if (paint.border || paint.rendered) marks.push(paint);
    },
  });
  expect(marks).toEqual([{ rendered: tileOf({ face: "pennant" }, "rest") }]);
});

it("shows where the keyboard is, on a button and on a plain field", () => {
  const plain = row([], { width: 60, height: 40, element: { tag: "button", label: "Plain", press: () => {} } });
  view.show(() => column([button("Cut", () => {}), plain]));
  const drawnNow = () => {
    const drawn: string[] = [];
    view.draw({ ...NOTHING_DRAWN, plate: (...plate) => void drawn.push(JSON.stringify(plate.slice(0, 5))) });
    return drawn.join();
  };
  const atRest = drawnNow();
  const lit = [...surface.querySelectorAll("button")].map((pressable) => {
    vi.spyOn(pressable, "matches").mockReturnValue(true);
    pressable.focus();
    return drawnNow();
  });
  expect(new Set([atRest, ...lit]).size).toBe(3);
});

it("makes the latest layout available to the overlay before painting the frame", () => {
  const shown = vi.fn();
  view.showWhenDrawn(() => column([button("First", () => {})]), shown);
  view.showWhenDrawn(() => column([button("Second", () => {})]), shown);

  view.advance(1 / 60);
  expect(surface.textContent).toContain("Second");
  expect(shown).toHaveBeenCalledOnce();
  expect(view.takeStale()).toBe(true);
  expect(shown).toHaveBeenCalledOnce();
});

it("lays out only the last of the screens it is given before it is drawn", () => {
  const built: string[] = [];
  const shown = vi.fn();
  const screenOf = (words: string) => () => {
    built.push(words);
    return column([button(words, () => {})]);
  };
  view.showWhenDrawn(screenOf("Attacking"), shown);
  view.showWhenDrawn(screenOf("Victory"), shown);
  expect(built).toEqual([]);

  expect(view.takeStale()).toBe(true);
  expect(built).toEqual(["Victory"]);
  expect(surface.textContent).toContain("Victory");
  expect(shown).toHaveBeenCalledOnce();

  expect(view.takeStale()).toBe(false);
  expect(built).toEqual(["Victory"]);
});

it("lays out the result of a press once and uses the latest action before the next picture", async () => {
  const built: string[] = [];
  const pressed: string[] = [];
  const show = (name: string) =>
    view.showWhenDrawn(
      () => {
        built.push(name);
        return column([
          button(name, () => {
            pressed.push(name);
          }),
        ]);
      },
      () => {},
    );
  view.show(() =>
    column([
      button("Pick", () => {
        show("Picking");
        show("Picked");
      }),
    ]),
  );
  const press = () => surface.querySelector("button")!.click();
  press();
  await Promise.resolve();
  expect(built).toEqual(["Picked"]);
  expect(surface.textContent).toBe("Picked");
  show("Latest");
  press();
  expect(pressed).toEqual(["Latest"]);
  await Promise.resolve();
  expect(built).toEqual(["Picked", "Latest"]);
});

it("keeps every key and press that comes before the next picture", async () => {
  let amount = 1;
  const laidOut: number[] = [];
  const amountScreen = () => {
    const standing = amount;
    laidOut.push(standing);
    return column([
      input({ value: String(standing), style: TYPE.body, color: INK, onType: (typed) => setAmount(Number(typed)) }),
      button("+", () => setAmount(standing + 1)),
    ]);
  };
  const show = () => view.showWhenDrawn(amountScreen, () => {});
  const setAmount = (next: number) => {
    amount = next;
    queueMicrotask(() => queueMicrotask(show));
  };
  const isAnswered = (next: number) => vi.waitFor(() => expect(laidOut.at(-1)).toBe(next));
  show();
  view.takeStale();
  const field = surface.querySelector("input")!;

  for (const [key, next] of [
    ["4", 14],
    ["0", 140],
  ] as const) {
    field.value += key;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await isAnswered(next);
    expect(field.value).toBe(String(next));
  }
  for (const next of [141, 142]) {
    surface.querySelector("button")!.click();
    await isAnswered(next);
    expect(field.value).toBe(String(next));
  }
});

it("prints the reading body and its links in dark ink while keeping the close and picture in colour", async () => {
  const { tone, skin } = APP_LOOK;
  const paper = skin.letters.paper!;
  view.show(() =>
    column([
      frame({
        phone: true,
        reading: true,
        title: "Ledger",
        closing: { label: "Shut", close: () => {} },
        width: 300,
        maxHeight: 240,
        body: [
          image("/seal.webp", 24),
          text("Entry", TYPE.body, tone.muted),
          paragraph({ parts: [{ link: "Source", href: "/" }] }),
        ],
      }),
    ]),
  );
  await vi.waitFor(() => {
    const words = new Map<string, UiColor>();
    const faces: string[] = [];
    const pictures: unknown[] = [];
    view.draw({
      ...NOTHING_DRAWN,
      plate: (_x, _y, _width, _height, { rendered }) => {
        if (rendered) faces.push(rendered.url);
      },
      line: (_x, _y, line, node) => void words.set(line, node.color),
      image: (_x, _y, { url, grey, opacity }) => void pictures.push([url, grey ?? false, opacity ?? 1]),
    });
    expect(words.has("Ledger")).toBe(false);
    expect(words.get("Entry")).toEqual(colorOf(paper.muted));
    expect(words.get("Source")).toEqual(colorOf(paper.ink));
    expect(faces).toEqual([APP_LOOK.close.rest.url, APP_LOOK.surface.paper.rest.rendered!.url]);
    expect(pictures).toEqual([["/seal.webp", false, 1]]);
  });
});

it("keeps a finger-sized target on both axes for small icons, close and amount controls", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
  try {
    view.dispose();
    view = new UiView(surface, appViewStyle());
    view.show(() =>
      column([
        iconButton("one", "", vi.fn(), { size: "small" }),
        iconButton("two", "", vi.fn(), { kind: "close" }),
        sizeRow({
          label: "units",
          value: 2,
          most: 4,
          words: { more: "up", fewer: "down", max: "all" },
          onSize: vi.fn(),
        }),
        input({ value: "7", style: { ...TYPE.label, size: 12 }, color: INK, onType: vi.fn() }),
      ]),
    );
    const buttons = [...surface.querySelectorAll("button")];
    expect(buttons).toHaveLength(5);
    for (const button of nonEmpty(buttons)) {
      expect(parseFloat(button.style.width)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(button.style.height)).toBeGreaterThanOrEqual(44);
    }
    const field = [...surface.querySelectorAll("input")].at(-1)!;
    expect(field.style.fontSize).toBe("16px");
    await vi.waitFor(() => {
      const sizes: number[] = [];
      view.draw({
        ...NOTHING_DRAWN,
        line: (_x, _y, value, node) => {
          if (value === "7") sizes.push(node.style.size);
        },
      });
      expect(sizes).toEqual([parseFloat(field.style.fontSize)]);
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it("refreshes only the fixed map and its press targets", () => {
  const press = vi.fn();
  const card = (name: string) =>
    column([button(name, () => press(name))], { key: "map", width: 240, height: 240, element: { tag: "section" } });
  const screen = vi.fn(() => column([card("before")]));
  view.show(screen);
  view.takeStale();
  view.refreshFixed(card("after"));
  expect(view.takeStale()).toBe(true);
  surface.querySelector("button")!.click();
  expect(press.mock.calls).toEqual([["after"]]);
  expect(screen).toHaveBeenCalledOnce();
});

it.each([
  [200, 12],
  [600, 30],
  [900, 36],
])("fades the last row in a %ipx viewport", (height, expected) => {
  view.show(() =>
    column([column([image("/mark.png", 40), column([], { height: 1000 })], { width: 300, height, scroll: {} })]),
  );
  const fades: number[] = [];
  view.draw({ ...NOTHING_DRAWN, image: (_x, _y, _node, { fade }) => fades.push(fade!.after) });
  expect(fades).toEqual([expected]);
});
