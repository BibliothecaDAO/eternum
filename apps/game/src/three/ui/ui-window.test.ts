import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sheetsSteppedBack } from "@/testing/sheet-history";

import { kitOf, button, TYPE, appViewStyle } from "./ui-kit";
import { sizeWithin, UiLayout, type UiPlaced } from "./ui-layout";
import { hudLook } from "./hud-look";
import { APP_LOOK } from "./ui-look";
import { column, stack, text, type UiNode } from "./ui-node";
import { UiView } from "./ui-view";
import { overPage } from "./ui-window";

const PAGE = { width: 1000, height: 600, phone: false, headInset: 0, footInset: 0 };
const INK = [1, 1, 1, 1] as const;
const { frame } = kitOf(APP_LOOK);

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
  const panel = frame({ title: "Orders", width: 400, maxHeight: 500, body: [] });
  const window = overPage({ ...PAGE, headInset: 84 }, panel, undefined, modal);
  const placed = placeWindow(window, PAGE);
  expect([placed.x, placed.y, window.paint]).toEqual([584, 100, undefined]);
});

it("keeps the phone sheet centred above its bottom inset with the page dimmed", () => {
  const page = { ...PAGE, phone: true, width: 390, height: 844, footInset: 24 };
  const window = overPage(page, frame({ title: "Orders", width: 330, maxHeight: 500, body: [] }));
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

it.each([true, false])(
  "keeps context and touch dismissal together without repeating the dialog name (phone %s)",
  (phone) => {
    const close = vi.fn();
    const panel = frame({
      title: "Camp",
      context: text("Hill", TYPE.labelStrong, INK),
      phone,
      closing: { label: "Leave", close },
      width: 300,
      maxHeight: 450,
      body: [text("Supplies", TYPE.body, INK)],
    });
    const head = placeWindow(overPage({ ...PAGE, phone }, panel), PAGE).children[0]!;
    if (phone) {
      const dismissal = head.children.at(-1)!;
      expect([dismissal.y - head.y, head.x + head.width - dismissal.x - dismissal.width]).toEqual([8, 8]);
    } else expect(head.height).toBeLessThanOrEqual(44);
    view.show(() => panel);
    expect(dialog("Camp")!.textContent).toContain("Hill");
    expect(dialog("Camp")!.querySelector("h2")).toBeNull();
    const leave = buttonNamed("Leave");
    expect(Boolean(leave)).toBe(phone);
    leave?.click();
    expect(close).toHaveBeenCalledTimes(phone ? 1 : 0);
  },
);

it("closes on a drag down of its grip by a finger, and not by a mouse", () => {
  openWindow("Oath");
  view.show(() =>
    frame({
      title: "Oath",
      phone: true,
      closing: { label: "Back", close: () => close("Oath") },
      width: 320,
      maxHeight: 400,
      body: [text("Camp", TYPE.body, INK)],
    }),
  );
  const head = buttonNamed("Back").parentElement!;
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

it("keeps a long window's foot in view, and scrolls its body, not the page behind", () => {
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
    view.show(() => overPage(PAGE, frame({ title: "Order", width: 330, maxHeight: 500, body: [], ...foot })));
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
      title: "Chat",
      body: [text("Hello", TYPE.body, INK)],
      width: -20,
      maxHeight: -32,
    }),
  );
  expect(dialog("Chat")?.textContent).toBe("ChatHello");
});

it.each([true, false])("keeps the dialog name and skips redundant titles on touch (%s)", (phone) => {
  view.show(() => frame({ title: "Chat", phone, width: 360, maxHeight: 500, body: [text("Hello", TYPE.body, INK)] }));
  expect(dialog("Chat")?.textContent).toBe(phone ? "Hello" : "ChatHello");
  view.show(() =>
    frame({
      title: "Chat",
      phone,
      width: 360,
      maxHeight: 500,
      context: text("Guild", TYPE.body, INK),
      body: [text("Hello", TYPE.body, INK)],
    }),
  );
  expect(dialog("Chat")?.textContent).toBe("GuildHello");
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

it("wraps a foot's note beside its button, never under it", () => {
  const line = "A note as long as two lines beside it";
  view.show(() =>
    overPage(
      PAGE,
      frame({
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

it.each([20, 60])("ends a foot's words %i high above the corner's bolt, beside a computer's button", (height) => {
  const desktop = kitOf(hudLook("frontier", false));
  const note = column([], { height });
  const actions = [desktop.button("Attack", () => {})];
  const drawn = desktop.frame({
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

it("holds what stands over its body still, right above the list that scrolls", () => {
  const node = frame({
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
  expect(paper.y).toBe(placed.children[0]!.height);
  const { rim } = APP_LOOK.skin.window;
  expect(paper.x).toBeGreaterThan(rim);
  expect(340 - paper.x - paper.width).toBe(paper.x);
  expect(tall - paper.y - paper.height).toBe(paper.x);
  expect(tall).toBeLessThanOrEqual(400);
});

it.each([true, false])("keeps a title on desktop and a dismiss control on touch (phone %s)", (phone) => {
  const closeOrder = vi.fn();
  const order = kitOf(hudLook("frontier", phone)).frame({
    title: "North",
    width: 330,
    maxHeight: 350,
    body: [column([], { height: 900 })],
    closing: { label: "Back", close: closeOrder },
  });
  view.show(() => overPage(PAGE, order));
  expect(dialog("North")!.querySelector("h2")?.textContent).toBe(phone ? undefined : "North");
  const sheet = placeWindow(overPage(PAGE, order), PAGE);
  const scroller = sheet.children.find(({ node }) => node.kind === "box" && node.scroll)!;
  expect(scroller.height).toBeGreaterThanOrEqual(phone ? 270 : 300);
  expect(surface.querySelector("[data-cut-words]")).toBeNull();
  const back = dialog("North")!.querySelector<HTMLButtonElement>('button[aria-label="Back"]');
  expect(back !== null).toBe(phone);
  back?.click();
  expect(closeOrder).toHaveBeenCalledTimes(phone ? 1 : 0);
});
