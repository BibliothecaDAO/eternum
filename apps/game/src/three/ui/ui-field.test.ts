import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { NOTHING_DRAWN } from "@/testing/nothing-drawn";
import { giveTestPageAnInterfaceSurface, testLetters } from "@/testing/interface-surface";

import { fieldsOf } from "./ui-field";
import { hudLook } from "./hud-look";
import { button, kitOf, appViewStyle } from "./ui-kit";
import { APP_LOOK } from "./ui-look";
import { column, stack, text, type UiBox, type UiInput, type UiText } from "./ui-node";
import { forgetTextMeasures } from "./ui-type";
import { UiView } from "./ui-view";

const { confirm } = kitOf(APP_LOOK);

const { typingField, codeBoxes, sizeRow } = fieldsOf(APP_LOOK);
const PAGE = { width: 600, height: 400 };

let view: UiView;
let surface: HTMLElement;

const typedInto = async (value: string, caret = value.length, field = "input") => {
  const input = surface.querySelector<HTMLInputElement>(field)!;
  input.focus();
  input.value = value;
  input.setSelectionRange(caret, caret);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await Promise.resolve();
  return input;
};

const drawn = () => {
  const words: { text: string; x: number }[] = [];
  const carets: number[] = [];
  view.draw({
    ...NOTHING_DRAWN,
    plate: (x, _y, width) => void (width === 1 && carets.push(x)),
    line: (x: number, _y: number, text: string, _node: UiText) => void words.push({ text, x }),
  });
  return { words, carets };
};

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});

afterEach(() => {
  view.dispose();
  surface.remove();
  testLetters.share = 0.5;
  forgetTextMeasures();
  vi.restoreAllMocks();
});

it("shows what is typed, word by word, with the caret after the last letter", async () => {
  let value = "";
  const show = () =>
    view.show(() => stack([typingField({ label: "Note", value, onType: (text) => ((value = text), show()) })], PAGE));
  show();
  await typedInto("two words");
  await vi.waitFor(() =>
    expect(drawn()).toEqual({
      words: [
        { text: "Note", x: 0 },
        { text: "two", x: 16 },
        { text: " ", x: 40 },
        { text: "words", x: 48 },
      ],
      carets: [88],
    }),
  );
});

it("ends a hint wider than its field in an ellipsis, and shows one that fits whole", async () => {
  const hintAt = (width: number) => {
    const placeholder = "Message Prowess";
    const field = typingField({ label: "Chat", labelUnseen: true, placeholder, value: "", width, onType: () => {} });
    view.show(() => stack([field], PAGE));
    return drawn()
      .words.map(({ text }) => text)
      .join("");
  };
  await vi.waitFor(() => expect(hintAt(100)).toBe("Message…"));
  expect(hintAt(200)).toBe("Message Prowess");
});

it("puts back what the caller refuses, and keeps the caret where the player types", async () => {
  view.show(() =>
    stack([codeBoxes({ label: "Code", value: "12", length: 6, refused: false, onType: () => {} })], PAGE),
  );
  const input = await typedInto("1x2", 2);
  expect(input.value).toBe("12");
  expect(input.selectionStart).toBe(1);
});

it("leaves a letter still being composed alone until it is whole", async () => {
  view.show(() => stack([typingField({ label: "Note", value: "", onType: () => {} })], PAGE));
  const input = surface.querySelector("input")!;
  input.dispatchEvent(new Event("compositionstart", { bubbles: true }));
  await typedInto("に");
  expect(input.value).toBe("に");
  input.dispatchEvent(new Event("compositionend", { bubbles: true }));
  await Promise.resolve();
  expect(input.value).toBe("");
});

it("hands its keys to the caller and to no shortcut of the page", () => {
  const shortcut = vi.fn();
  window.addEventListener("keydown", shortcut);
  const keys: string[] = [];
  const onKey = (key: string) => (keys.push(key), key === "Enter");
  view.show(() => stack([typingField({ label: "Note", value: "", onType: () => {}, onKey })], PAGE));
  const press = (key: string) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    surface.querySelector("input")!.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect([press("Enter"), press("m")]).toEqual([true, false]);
  window.removeEventListener("keydown", shortcut);
  expect(keys).toEqual(["Enter", "m"]);
  expect(shortcut).not.toHaveBeenCalled();
});

it("takes the focus each time it is called, and not on any other change", () => {
  const show = (focusWhen: string, value: string) =>
    view.show(() => stack([typingField({ label: "Note", value, focusWhen, onType: () => {} })], PAGE));
  show("open", "");
  const input = surface.querySelector("input")!;
  expect(document.activeElement).toBe(input);
  input.blur();
  show("open", "a");
  expect(document.activeElement).not.toBe(input);
  show("reply", "a");
  expect(document.activeElement).toBe(input);
});

it("scrolls to the part it calls the focus to", async () => {
  const rows = Array.from({ length: 30 }, (_, index) => button(`Row ${index}`, () => {}));
  const show = (called: number) =>
    view.show(() =>
      stack(
        [
          column(
            rows.map((row, index) => ({
              ...row,
              element: { ...row.element!, focusWhen: index === called ? "opened" : undefined },
            })),
            { scroll: { maxHeight: 100 } },
          ),
        ],
        PAGE,
      ),
    );
  const topOf = (label: string) => {
    let top = 0;
    const note = (_x: number, y: number, text: string) => void (text === label && (top = y));
    view.draw({
      ...NOTHING_DRAWN,
      line: note,
    });
    return top;
  };
  show(29);
  await vi.waitFor(() => {
    view.advance(10);
    const top = topOf("Row 29");
    expect([top > 0, top < 100]).toEqual([true, true]);
  });
});

it.each([0, 150, 260])("keeps the typed field in sight when its rows get shorter, %i px down them", async (above) => {
  const show = (rows: number) =>
    view.show(() =>
      stack(
        [
          column(
            [
              column([], { height: above }),
              typingField({ label: "Name", value: "", onType: () => {} }),
              column([], { height: 400 }),
            ],
            { scroll: {}, height: rows },
          ),
        ],
        PAGE,
      ),
    );
  const hintTop = () => {
    let top = Number.NaN;
    view.draw({ ...NOTHING_DRAWN, line: (_x, y, text) => void (text === "Name" && (top = y)) });
    return top;
  };
  show(340);
  await vi.waitFor(() => expect(hintTop()).not.toBeNaN());
  surface.querySelector<HTMLInputElement>("input")!.focus();
  view.advance(10);
  show(120);
  view.advance(10);
  expect(hintTop()).toBeGreaterThanOrEqual(0);
  expect(hintTop() + 20).toBeLessThanOrEqual(120);
});

const underWords = (words: string) =>
  view.show(() =>
    stack(
      [
        column(
          [
            column([], { height: 132 }),
            text(words, APP_LOOK.type.body, APP_LOOK.tone.muted, { width: 266 }),
            typingField({ label: "Name", labelUnseen: true, value: "Maelis", onType: () => {} }),
            column([], { height: 400 }),
          ],
          { scroll: {}, height: 200 },
        ),
      ],
      PAGE,
    ),
  );

const fieldEdges = () => {
  const { top, height } = surface.querySelector<HTMLElement>("input")!.style;
  const slid = Number(/translateY\((-?[\d.]+)px\)/.exec(surface.innerHTML)?.[1] ?? 0);
  return { top: parseFloat(top) + slid, foot: parseFloat(top) + parseFloat(height) + slid };
};

const loadsHeld = () => {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  vi.spyOn(document.fonts, "load").mockImplementation(() => held.then(() => []));
  return async (share: number) => {
    const topOfField = () => surface.querySelector("input")!.style.top;
    const before = topOfField();
    testLetters.share = share;
    arrive();
    await vi.waitFor(() => expect(topOfField()).not.toBe(before));
    view.advance(10);
  };
};

const ONE_LINE = "x".repeat(16) + " " + "x".repeat(15);

it("keeps the typed field and its selection when a line over it wraps in the face that comes after the window's size", async () => {
  underWords(ONE_LINE);
  await vi.waitFor(() => expect(drawn().words.map(({ text }) => text)).toContain("Maelis"));
  const input = surface.querySelector<HTMLInputElement>("input")!;
  input.focus();
  input.setSelectionRange(1, 3);
  view.advance(10);
  const before = fieldEdges();
  const faceComes = loadsHeld();
  window.dispatchEvent(new Event("resize"));
  view.restyle(appViewStyle());
  underWords(ONE_LINE);
  view.advance(10);
  expect(fieldEdges()).toEqual(before);
  await faceComes(0.6);
  expect(drawn().words.filter(({ text }) => text.startsWith("x"))).toHaveLength(2);
  expect(fieldEdges().top).toBeGreaterThanOrEqual(0);
  expect(fieldEdges().foot).toBeLessThanOrEqual(200);
  expect([document.activeElement, input.value, input.selectionStart, input.selectionEnd]).toEqual([
    input,
    "Maelis",
    1,
    3,
  ]);
});

it("draws every letter, typed ones too, in the first drawing after the window's size and the style change", async () => {
  underWords("Two words");
  await vi.waitFor(() => expect(drawn().words).not.toEqual([]));
  const before = drawn().words;
  loadsHeld();
  window.dispatchEvent(new Event("resize"));
  view.restyle(appViewStyle());
  underWords("Two words");
  expect(drawn().words).toEqual(before);
});

it.each([
  { rows: 200, shows: "the line too" },
  { rows: 60, shows: "the field alone" },
])("brings a typed field's error line into sight with it in rows of $rows: $shows", ({ rows }) => {
  const show = (error?: string) =>
    view.show(() =>
      stack(
        [
          column(
            [
              column([], { height: 300 }),
              typingField({ label: "Name", labelUnseen: true, value: "M", error, onType: () => {} }),
              column([], { height: 400 }),
            ],
            { scroll: {}, height: rows },
          ),
        ],
        PAGE,
      ),
    );
  show();
  surface.querySelector<HTMLInputElement>("input")!.focus();
  view.advance(10);
  show("Too short");
  view.advance(10);
  const { top, foot } = fieldEdges();
  expect(top).toBeGreaterThanOrEqual(0);
  expect(foot).toBeLessThanOrEqual(rows);
  const line = 6 + APP_LOOK.type.label.line;
  if (rows === 200) expect(foot + line).toBeLessThanOrEqual(rows);
});

it.each([
  { what: "its line stays whole", from: 12, by: 48 },
  { what: "its line stays clear of the fade", from: 12, by: 36 },
  { what: "the field stays clear of the fade", from: 60, by: -48 },
])("gives up nothing of a typed field and its error line that was in sight, gaining another: $what", ({ from, by }) => {
  const ROWS = 124;
  const show = (above: number) =>
    view.show(() =>
      stack(
        [
          column(
            [
              column([], { height: above }),
              typingField({ label: "Name", labelUnseen: true, value: "M", error: "Too short", onType: () => {} }),
              column([], { height: 400 }),
            ],
            { scroll: {}, height: ROWS },
          ),
        ],
        PAGE,
      ),
    );
  show(300);
  surface.querySelector<HTMLInputElement>("input")!.focus();
  view.advance(10);
  const scrolled = new WheelEvent("wheel", {
    deltaY: fieldEdges().top - from,
    bubbles: true,
    cancelable: true,
    clientX: 50,
    clientY: 50,
  });
  surface.dispatchEvent(scrolled);
  view.advance(10);
  expect(fieldEdges().top).toBe(from);
  show(300 + by);
  view.advance(10);
  const { top, foot } = fieldEdges();
  expect(top).toBeGreaterThanOrEqual(20);
  expect(foot + 6 + APP_LOOK.type.label.line).toBeLessThanOrEqual(ROWS - 12);
});

it("draws what stands in the place of a typed field that goes, whose focus the browser takes as it leaves", () => {
  view.show(() =>
    stack([column([typingField({ label: "Name", value: "", onType: () => {} })], { scroll: {}, height: 200 })], PAGE),
  );
  surface.querySelector<HTMLInputElement>("input")!.focus();
  const { remove } = Element.prototype;
  vi.spyOn(Element.prototype, "remove").mockImplementation(function (this: Element) {
    const focused = document.activeElement;
    if (this.contains(focused)) (focused as HTMLElement).blur();
    remove.call(this);
  });
  view.show(() => stack([button("Back", () => {})], PAGE));
  expect(surface.querySelector("input")).toBeNull();
  expect(surface.querySelector("button")).not.toBeNull();
});

it("leaves the rows where the player scrolled them, in a new style and when its faces come", async () => {
  underWords(ONE_LINE);
  await vi.waitFor(() => expect(drawn().words).not.toEqual([]));
  surface.querySelector<HTMLInputElement>("input")!.focus();
  view.advance(10);
  surface
    .querySelector("input")!
    .dispatchEvent(new WheelEvent("wheel", { deltaY: 300, bubbles: true, cancelable: true, clientX: 50, clientY: 50 }));
  view.advance(10);
  const scrolled = fieldEdges();
  expect(scrolled.foot).toBeLessThan(0);
  const faceComes = loadsHeld();
  window.dispatchEvent(new Event("resize"));
  view.restyle(appViewStyle());
  underWords(ONE_LINE);
  view.advance(10);
  expect(fieldEdges()).toEqual(scrolled);
  await faceComes(0.6);
  expect(fieldEdges().foot).toBeLessThan(0);
});

it("puts the focus on a question's keep word when it opens, and only then", () => {
  const show = (asked: boolean, busy?: string) =>
    view.show(() =>
      stack(
        [
          button("Delete", () => {}),
          asked &&
            confirm({
              title: "Do it?",
              lines: ["It is lost."],
              verb: "Do it",
              keepWord: "Keep",
              kind: "danger",
              keep: () => {},
              act: () => {},
              busy,
            }),
        ],
        PAGE,
      ),
    );
  const focused = () => document.activeElement?.textContent;
  show(false);
  expect(focused()).not.toBe("Keep");
  show(true);
  expect(focused()).toBe("Keep");
  expect(surface.querySelector('[role="alertdialog"]')?.getAttribute("aria-label")).toBe("Do it?");
  (document.activeElement as HTMLElement).blur();
  show(true);
  expect(focused()).not.toBe("Keep");
  show(true, "Doing it");
  expect([...surface.querySelectorAll("button")].map((each) => each.disabled)).toEqual([false, true, true]);
});

it("makes a code's boxes narrower where there is less room", () => {
  const widthOf = (most?: number) => {
    view.show(() =>
      stack([codeBoxes({ label: "Code", value: "", length: 6, refused: false, most, onType: () => {} })], PAGE),
    );
    return surface.querySelector("input")!.style.width;
  };
  expect([widthOf(), widthOf(298), widthOf(500)]).toEqual(["328px", "298px", "328px"]);
});

const showSize = (options: { value: number; most: number; max?: number; step?: number; disabled?: boolean }) => {
  const held = { size: options.value };
  const show = () =>
    view.show(() =>
      stack(
        [
          sizeRow({
            label: "Troops",
            words: { fewer: "Fewer", more: "More", max: "Max" },
            ...options,
            value: held.size,
            onSize: (size) => ((held.size = size), show()),
          }),
        ],
        PAGE,
      ),
    );
  show();
  return held;
};
const typedSize = (value: string, caret?: number) => typedInto(value, caret, 'input[inputmode="numeric"]');
const buttonOf = (name: string) =>
  [...surface.querySelectorAll("button")].find((one) => (one.getAttribute("aria-label") ?? one.textContent) === name)!;
const press = async (name: string) => {
  buttonOf(name).click();
  await Promise.resolve();
};

it("writes a size with its commas as it is typed, never over the most, the caret where the player types", async () => {
  const held = showSize({ value: 0, most: 5_000 });
  const input = await typedSize("12345", 1);
  expect([held.size, input.value]).toEqual([5_000, "5,000"]);
  await typedSize("5,1000", 3);
  await typedSize("1250", 2);
  expect([held.size, input.value, input.selectionStart]).toEqual([1_250, "1,250", 3]);
});

it("takes an emptied size as none at once, and stays blank until the player leaves it", async () => {
  const held = showSize({ value: 40, most: 100 });
  const input = await typedSize("");
  expect([held.size, input.value]).toEqual([0, ""]);
  input.blur();
  expect(input.value).toBe("0");
});

it("goes up and down by its step, to its ends, and Max takes the max short of the most", async () => {
  const held = showSize({ value: 100, most: 500, max: 400, step: 100 });
  await press("Fewer");
  expect([held.size, buttonOf("Fewer").disabled]).toEqual([0, true]);
  await press("More");
  expect(held.size).toBe(100);
  await press("Max");
  expect([held.size, buttonOf("Max").getAttribute("aria-pressed")]).toEqual([400, "true"]);
  await press("More");
  expect([held.size, buttonOf("More").disabled, buttonOf("Max").getAttribute("aria-pressed")]).toEqual([
    500,
    true,
    "false",
  ]);
  await typedSize("250");
  expect(held.size).toBe(200);
});

it("takes no press, no slide and no typing while it is disabled", () => {
  showSize({ value: 40, most: 100, disabled: true });
  expect([...surface.querySelectorAll("button")].map((one) => one.disabled)).toEqual([true, true, true]);
  expect([...surface.querySelectorAll("input")].map((one) => one.disabled)).toEqual([true, true]);
});

it("frames a refused field in red at rest, pointed at and typed in, and no other", () => {
  const edges = (error?: string) => {
    const well = typingField({ label: "Name", value: "x", error, onType: () => {} }).children.flatMap((child) =>
      child && child.kind === "box" ? child.children : [],
    );
    const typed = well.find((child) => child && child.kind === "input") as UiInput;
    return [typed.paint, typed.hover, typed.focus].map((paint) => paint?.border);
  };
  const { bad } = APP_LOOK.tone;
  expect(edges("Too short")).toEqual([bad, bad, bad]);
  expect(edges()).not.toContain(bad);
});

it("says what is wrong to a reader who cannot see it", () => {
  view.show(() => stack([typingField({ label: "Name", value: "x", error: "Too short", onType: () => {} })], PAGE));
  const input = surface.querySelector("input")!;
  expect([input.ariaLabel ?? input.getAttribute("aria-label"), input.getAttribute("aria-invalid")]).toEqual([
    "Name",
    "true",
  ]);
  expect(input.getAttribute("aria-description")).toBe("Too short");
});

it("rims every code box: muted while it waits, the next one its own, all red when the code is refused", () => {
  const rimsOf = (refused: boolean) => {
    const boxes = codeBoxes({ label: "Code", value: "12", length: 4, refused, onType: () => {} }).children[0] as UiBox;
    return boxes.children.map((box) => (box && box.kind === "box" ? box.paint?.border : undefined));
  };
  const { muted, bad } = APP_LOOK.tone;
  const next = APP_LOOK.surface.well.chosen.border;
  expect(rimsOf(false)).toEqual([muted, muted, next, muted]);
  expect(rimsOf(true)).toEqual([bad, bad, bad, bad]);
});

it.each([true, false])("starts a match's typed words clear of the plate's point (phone %s)", async (phone) => {
  const field = fieldsOf(hudLook("frontier", phone)).typingField;
  view.show(() => stack([field({ label: "Note", labelUnseen: true, value: "word", onType: () => {} })], PAGE));
  await vi.waitFor(() => expect(drawn().words).toEqual([{ text: "word", x: 16 }]));
});

it.each([
  { slid: "less than the kit's letters need", scrolled: 20, caret: 20, startsAt: 16 + 128 - 160 },
  { slid: "past the caret", scrolled: 100, caret: 2, startsAt: 0 },
])("keeps the caret in a field the browser slid $slid", async ({ scrolled, caret, startsAt }) => {
  let value = "";
  const show = () =>
    view.show(() =>
      stack(
        [
          column(
            [typingField({ label: "Note", labelUnseen: true, value, onType: (text) => ((value = text), show()) })],
            {
              width: 160,
            },
          ),
        ],
        PAGE,
      ),
    );
  show();
  const input = await typedInto("abcdefghijklmnopqrst", caret);
  Object.defineProperty(input, "scrollLeft", { value: scrolled });
  await vi.waitFor(() => {
    const { words, carets } = drawn();
    expect(words).toEqual([{ text: "abcdefghijklmnopqrst", x: startsAt }]);
    expect(carets).toEqual([startsAt + caret * 8]);
  });
});
