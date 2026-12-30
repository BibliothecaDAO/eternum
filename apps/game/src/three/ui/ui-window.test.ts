import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sheetsSteppedBack } from "@/testing/sheet-history";

import { kitOf, button, TYPE, appViewStyle } from "./ui-kit";
import { sizeWithin, UiLayout, type UiPlaced } from "./ui-layout";
import { hudLook } from "./hud-look";
import { APP_LOOK, type UiLook } from "./ui-look";
import { column, stack, text, type UiNode } from "./ui-node";
import { UiView } from "./ui-view";
import { overPage } from "./ui-window";

const PAGE = { width: 1000, height: 600, phone: false, headInset: 0, footInset: 0 };
const INK = [1, 1, 1, 1] as const;
const { frame } = kitOf(APP_LOOK);
const BANNER = { eyebrow: "Realm", artUrl: "/mark.webp" };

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
      banner: BANNER,
      title: name,
      closing: { label: `Close ${name}`, close: () => close(name) },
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
  view = new UiView(surface, appViewStyle());
  show();
});

afterEach(async () => {
  view.dispose();
  surface.remove();
  vi.restoreAllMocks();
  await sheetsSteppedBack();
});

const placeWindow = (window: UiNode, page: typeof PAGE) =>
  new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(window, 0, 0, page.width, page.height).children[0]!;

it.each([true, false])("holds a desktop window clear of the game centre and the top inset (modal %s)", (modal) => {
  const panel = frame({ banner: BANNER, title: "Orders", width: 400, maxHeight: 500, body: [] });
  const window = overPage({ ...PAGE, headInset: 84 }, panel, undefined, modal);
  const placed = placeWindow(window, PAGE);
  expect([placed.x, placed.y, window.paint]).toEqual([584, 100, undefined]);
});

it("keeps the phone sheet centred above its bottom inset with the page dimmed", () => {
  const page = { ...PAGE, phone: true, width: 390, height: 844, footInset: 24 };
  const window = overPage(page, frame({ banner: BANNER, title: "Orders", width: 330, maxHeight: 500, body: [] }));
  const placed = placeWindow(window, page);
  expect([placed.x, placed.y + placed.height]).toEqual([30, 814]);
  expect(window.paint?.fill).toBeDefined();
});

it("takes the page behind out of reach while a window stands, and gives the focus back once it closes", () => {
  const opener = buttonNamed("Open");
  opener.focus();
  openWindow("Oath");
  expect(opener.closest("[inert]")).not.toBeNull();
  expect(dialog("Oath")!.parentElement!.closest("[data-kit-modal]")).not.toBeNull();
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

it("leaves Escape to an external modal without closing the game window beneath it", () => {
  openWindow("Oath");
  const picker = document.createElement("div");
  picker.setAttribute("aria-modal", "true");
  picker.tabIndex = -1;
  document.body.append(picker);
  try {
    picker.focus();
    expect(pressKey("Escape")).toBe(true);
    expect(open).toEqual(["Oath"]);
  } finally {
    picker.remove();
  }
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
  expect(document.activeElement).toBe(buttonNamed("Send Oath"));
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

it.each([true, false])("fits the place, title and touch dismissal in a single row (phone %s)", (phone) => {
  const close = vi.fn();
  const panel = frame({
    title: "Camp",
    lead: text("Hill", TYPE.labelStrong, INK),
    phone,
    closing: { label: "Leave", close },
    width: 300,
    maxHeight: 450,
    body: [text("Supplies", TYPE.body, INK)],
  });
  const head = placeWindow(overPage({ ...PAGE, phone }, panel), PAGE).children[0]!;
  expect(head.height).toBe(44);
  view.show(() => panel);
  expect(dialog("Camp")!.textContent).toContain("HillCamp");
  expect(dialog("Camp")!.querySelector("h2")?.textContent).toBe("Camp");
  const leave = buttonNamed("Leave");
  expect(Boolean(leave)).toBe(phone);
  leave?.click();
  expect(close).toHaveBeenCalledTimes(phone ? 1 : 0);
});

it("closes on a drag down of its head by a finger, and not by a mouse", () => {
  openWindow("Oath");
  const head = dialog("Oath")!.querySelector("h2")!;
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
  surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 200, clientX: 800, clientY: 300, cancelable: true }));
  view.advance(10);
  expect([...surface.querySelectorAll<HTMLElement>("[style*='translateY']")].map((one) => one.style.transform)).toEqual(
    ["translateY(0px)", "translateY(-200px)"],
  );
});

it.each([false, true])("keeps the bottom inset inside the scroll only under pinned headings (%s)", (pinned) => {
  const long = frame({
    banner: BANNER,
    title: "Rules",
    width: 330,
    maxHeight: 500,
    over: pinned ? [column([], { height: 32 })] : undefined,
    body: [column([], { height: 2000 })],
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(long, 0, 0, 330, 500);
  const scroller = placed.children.find(({ node }) => node.kind === "box" && node.scroll)!;
  expect([placed.height, scroller.y + scroller.height]).toEqual([500, pinned ? 500 : 500 - APP_LOOK.window.bodyPad[2]]);
});

it("gives a lone button the whole foot, and two buttons, or one beside a note, their own width", () => {
  const act = button("Act", () => {});
  const widthOfAct = (foot: { actions: UiNode[]; note?: UiNode }) => {
    view.show(() =>
      overPage(PAGE, frame({ banner: BANNER, title: "Order", width: 330, maxHeight: 500, body: [], ...foot })),
    );
    return parseFloat(buttonNamed("Act").style.width);
  };
  const own = widthOfAct({ actions: [button("Back", () => {}), act] });
  expect(own).toBeLessThan(150);
  expect(widthOfAct({ actions: [act], note: text("Free", TYPE.body, INK) })).toBe(own);
  expect(widthOfAct({ actions: [act] })).toBe(330 - APP_LOOK.skin.window.corner * 2);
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
  const point = (name: string, type: string, clientX = 0) =>
    buttonNamed(name).dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, pointerId: 1, isPrimary: true }));
  const tap = (name: string) => {
    point(name, "pointerdown");
    point(name, "pointerup", 2);
  };
  tap("First");
  tap("Places");
  point("Elsewhere", "pointerdown");
  point("Elsewhere", "pointermove", 40);
  point("Elsewhere", "pointerup");
  point("Elsewhere", "pointerdown");
  point("Elsewhere", "pointercancel");
  point("Elsewhere", "pointerup");
  point("Elsewhere", "pointerdown");
  point("Elsewhere", "pointerup", 80);
  expect(close).not.toHaveBeenCalled();
  tap("Elsewhere");
  expect(close).toHaveBeenCalledOnce();
});

it("draws a window that opens before the page has a size", () => {
  view.show(() =>
    frame({
      banner: BANNER,
      title: "Chat",
      body: [text("Hello", TYPE.body, INK)],
      width: -20,
      maxHeight: -32,
    }),
  );
  expect(dialog("Chat")?.querySelector("h2")?.textContent).toBe("Chat");
});

it("moves the buttons that do not fit to a second line, inside the window", () => {
  const names = ["Fill the relics", "Climb the tower", "Let the army go"];
  const actions = names.map((name) => button(name, () => {}));
  view.show(() =>
    overPage(PAGE, frame({ banner: BANNER, title: "Army", width: 330, maxHeight: 500, body: [], actions })),
  );
  const pageLeft = (element: HTMLElement): number =>
    element === surface ? 0 : parseFloat(element.style.left || "0") + pageLeft(element.parentElement!);
  const rights = names.map((name) => pageLeft(buttonNamed(name)) + parseFloat(buttonNamed(name).style.width));
  expect(Math.max(...rights)).toBeLessThanOrEqual(pageLeft(dialog("Army")!) + 330);
  expect(new Set(names.map((name) => buttonNamed(name).style.top)).size).toBeGreaterThan(1);
});

const titleStyleIn = (look: UiLook, width: number) => {
  const drawn = kitOf(look).frame({ banner: BANNER, title: "Menu", width, maxHeight: 500, body: [] });
  const titleOf = (node: UiNode): UiNode | null => {
    if (node.kind === "text" && node.element?.tag === "h2") return node;
    if (node.kind !== "box") return null;
    return node.children.reduce<UiNode | null>((found, child) => found ?? (child ? titleOf(child) : null), null);
  };
  const title = titleOf(drawn);
  if (title?.kind !== "text") throw new Error("the window drew no title");
  return title.style;
};

it("draws a window's title in its look's own title letters, which fit the line laid out for them", () => {
  const match = hudLook("frontier", true);
  expect(titleStyleIn(match, 390)).toEqual({ ...match.type.heading, size: 21, line: 25 });
  expect(titleStyleIn(APP_LOOK, 430)).toEqual({ ...APP_LOOK.type.heading, size: 24, line: 29 });
  expect(titleStyleIn(APP_LOOK, 340)).toEqual({ ...APP_LOOK.type.heading, size: 21, line: 25 });
  for (const style of [titleStyleIn(match, 390), titleStyleIn(APP_LOOK, 430)])
    expect(style.size).toBeLessThan(style.line);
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
  view.show(() =>
    overPage(
      PAGE,
      frame({
        banner: BANNER,
        title: "Day 12 of 14",
        label: "Today",
        width: 400,
        maxHeight: 500,
        body: [],
      }),
    ),
  );
  expect(dialog("Today")!.querySelector("h2")!.textContent).toBe("Day 12 of 14");
  expect(dialog("Day 12 of 14")).toBeNull();
});

it("writes a name too long for one line on two, never cut", () => {
  const closing = { label: "Close", iconUrl: "/close.png", close: () => {} };
  view.show(() =>
    overPage(
      PAGE,
      frame({
        banner: BANNER,
        title: "Hyperstructure archive of the Deep",
        closing,
        width: 330,
        maxHeight: 500,
        body: [],
      }),
    ),
  );
  const title = surface.querySelector("h2")!;
  expect(title.textContent).toBe("Hyperstructure archive of the Deep");
  expect(surface.querySelector("[data-cut-words]")).toBeNull();
});

it("wraps a foot's note beside its button, never under it", () => {
  const line = "A note as long as two lines beside it";
  view.show(() =>
    overPage(
      PAGE,
      frame({
        banner: BANNER,
        title: "Castle",
        width: 330,
        maxHeight: 500,
        body: [],
        note: text(line, TYPE.body, INK),
        actions: [button("Upgrade", () => {})],
      }),
    ),
  );
  const note = [...surface.querySelectorAll<HTMLElement>("*")].find(
    (one) => one.children.length === 0 && one.textContent === line,
  )!;
  expect(parseFloat(note.style.height)).toBe(TYPE.body.line * 2);
});

it("gives a note taller than its button room of its own, and leaves a short note's foot as it is", () => {
  const build = button("Build", () => {});
  const heightWith = (note?: UiNode) => {
    view.show(() =>
      overPage(
        PAGE,
        frame({
          banner: BANNER,
          title: "Order",
          width: 330,
          maxHeight: 500,
          body: [],
          note,
          actions: [build],
        }),
      ),
    );
    return parseFloat(dialog("Order")!.style.height);
  };
  const bare = heightWith();
  const buttonHeight = parseFloat(surface.querySelector("button")!.style.height);
  expect(heightWith(text("Short", TYPE.body, INK))).toBe(bare);
  expect(heightWith(column([], { height: buttonHeight + 30 }))).toBe(bare + 30 + 8);
});

it("says its line right above its title, from the same left edge", () => {
  const drawn = frame({
    banner: { ...BANNER, eyebrow: "Seven of them" },
    title: "Boards",
    width: 340,
    maxHeight: 300,
    body: [],
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(drawn, 0, 0, 340, 300);
  const every = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(every)];
  const [title, line] = ["Boards", "Seven of them"].map(
    (said) => every(placed).find(({ node }) => node.kind === "text" && node.text === said)!,
  );
  expect([title!.x, title!.y]).toEqual([line!.x, line!.y + line!.height]);
});

it.each([20, 60])("ends a foot's words %i high above the corner's bolt, beside a computer's button", (height) => {
  const desktop = kitOf(hudLook("frontier", false));
  const note = column([], { height });
  const actions = [desktop.button("Attack", () => {})];
  const drawn = desktop.frame({
    banner: BANNER,
    title: "Camp",
    width: 340,
    maxHeight: 400,
    body: [],
    note,
    actions,
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(drawn, 0, 0, 340, 400);
  const every = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(every)];
  const words = every(placed).find((at) => at.node === note)!;
  expect(placed.y + placed.height - (words.y + words.height)).toBeGreaterThanOrEqual(APP_LOOK.skin.window.corner);
});

it.each([{ actions: [] }, { actions: [button("Upgrade", () => {})] }])(
  "starts a foot's note at the left edge of the rows above it, with $actions.length buttons",
  ({ actions }) => {
    const [row, note] = ["A row", "A note"].map((said) => text(said, TYPE.body, INK));
    const drawn = frame({
      banner: BANNER,
      title: "Castle",
      width: 340,
      maxHeight: 300,
      body: [row],
      note,
      actions,
    });
    const placed = new UiLayout(
      () => ({ first: 0, held: null }),
      () => column([]),
    ).place(drawn, 0, 0, 340, 300);
    const every = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(every)];
    const leftOf = (node: UiNode) => every(placed).find((at) => at.node === node)!.x;
    expect(leftOf(note!)).toBe(leftOf(row!));
  },
);

it.each([
  { pointer: "finger", coarse: true, reached: 44 },
  { pointer: "mouse", coarse: false, reached: 0 },
])("a small button and a chip answer a $pointer as high as it needs, around the plate drawn", ({ coarse, reached }) => {
  vi.stubGlobal("matchMedia", () => ({ matches: coarse }));
  const pointed = new UiView(surface, appViewStyle());
  vi.unstubAllGlobals();
  const small = button("Reply", () => {}, { size: "small" });
  const chip = kitOf(APP_LOOK).chip("Mute", { press: () => {} });
  pointed.show(() => column([stack([small, chip], { width: 300, height: 200, align: "center" })]));
  for (const [name, drawn] of [
    ["Reply", small.height!],
    ["Mute", chip.height!],
  ] as const) {
    const { top, height } = buttonNamed(name).style;
    expect(parseFloat(height)).toBe(Math.max(reached, drawn));
    expect(parseFloat(top) + parseFloat(height) / 2).toBe(100);
  }
  pointed.dispose();
});

it.each([true, false])("keeps a long title whole and clear of the top rim (phone %s)", (phone) => {
  const kit = kitOf(hudLook("frontier", phone));
  const node = kit.frame({
    banner: BANNER,
    title: "Hyperstructure Archive of the North",
    closing: { label: "Close", close: () => {} },
    width: 300,
    maxHeight: 400,
    body: [column([], { height: 40 })],
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(node, 0, 0, 300, 400);
  const every = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(every)];
  const title = every(placed).find((each) => each.node.element?.tag === "h2")!;
  const lineHeight = title.node.kind === "text" ? title.node.style.line : 0;
  expect(title.lines.join(" ")).toBe("Hyperstructure Archive of the North");
  expect(title.height).toBeGreaterThanOrEqual(lineHeight * 2);
  expect(title.y).toBeGreaterThanOrEqual(APP_LOOK.skin.window.rim + 10);
});

it("holds what stands over its body still, right above the list that scrolls", () => {
  const node = frame({
    banner: BANNER,
    title: "Shop",
    width: 340,
    maxHeight: 300,
    over: [column([], { key: "tabs", height: 40 })],
    body: [column([], { key: "list", height: 900 })],
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(node, 0, 0, 340, 300);
  const every = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(every)];
  const scroller = every(placed).find(({ node }) => node.kind === "box" && node.scroll)!;
  const tabs = every(placed).find(({ node }) => node.key === "tabs")!;
  expect(scroller.children.map(({ node }) => node.key)).toEqual(["list"]);
  expect(tabs.y + tabs.height).toBe(scroller.y);
  expect(scroller.y + scroller.height).toBeLessThanOrEqual(300);
});

it("stands a foot's line beside its button, and above two that would leave it no room", () => {
  const LINE = "A line said";
  const placed = (actions: string[]) => {
    const page = () =>
      frame({
        banner: BANNER,
        title: "Foot",
        width: 348,
        maxHeight: 500,
        body: [],
        note: text(LINE, TYPE.body, INK),
        actions: actions.map((word) => button(word, () => {})),
      });
    const layout = new UiLayout(() => ({ first: 0, held: null }), page);
    const all = (each: UiPlaced): UiPlaced[] => [each, ...each.children.flatMap(all)];
    return all(layout.place(page(), 0, 0, 348, sizeWithin(page(), 348).height));
  };
  const line = (parts: UiPlaced[]) => parts.find(({ lines }) => lines.join(" ") === LINE)!;
  const word = (parts: UiPlaced[], said: string) => parts.find(({ lines }) => lines.join(" ") === said)!;
  const alone = placed(["Attack"]);
  expect(line(alone).x + line(alone).width).toBeLessThan(word(alone, "Attack").x);
  const two = placed(["The way on, in words", "Second"]);
  expect(line(two).lines).toEqual([LINE]);
  expect(line(two).y + line(two).height).toBeLessThanOrEqual(word(two, "The way on, in words").y);
});

it.each([
  { length: "short", height: 80 },
  { length: "longer than the page", height: 900 },
])("lays the parchment inside its panel, clear of the rim on every side, under a $length text", ({ height }) => {
  const panel = frame({
    banner: BANNER,
    title: "Ledger",
    reading: true,
    width: 340,
    maxHeight: 400,
    body: [column([], { height })],
  });
  const tall = sizeWithin(panel, 340).height;
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(panel, 0, 0, 340, tall);
  const paper = placed.children.find(({ node }) => node.kind === "box" && node.paint?.rendered?.tile.face === "paper")!;
  expect(placed.children[0]).toMatchObject({ x: 0, width: placed.width });
  const { rim } = APP_LOOK.skin.window;
  expect(paper.x).toBeGreaterThan(rim);
  expect(340 - paper.x - paper.width).toBe(paper.x);
  expect(tall - paper.y - paper.height).toBe(paper.x);
  expect(tall).toBeLessThanOrEqual(400);
});

it.each([true, false])(
  "keeps a painted banner's heading and close action above scrolling orders (phone %s)",
  (phone) => {
    const closeOrder = vi.fn();
    const order = kitOf(hudLook("frontier", phone)).frame({
      title: "North",
      banner: { ...BANNER, eyebrow: "East" },
      width: 330,
      maxHeight: 350,
      body: [column([], { height: 900 })],
      closing: { label: "Back", close: closeOrder },
    });
    view.show(() => overPage(PAGE, order));
    expect(dialog("North")!.querySelector("h2")!.textContent).toEqual("North");
    expect(dialog("North")!.textContent).toContain("East");
    expect(surface.querySelector("[data-cut-words]")).toBeNull();
    const back = dialog("North")!.querySelector<HTMLButtonElement>('button[aria-label="Back"]');
    expect(back !== null).toBe(phone);
    back?.click();
    expect(closeOrder).toHaveBeenCalledTimes(phone ? 1 : 0);
  },
);
