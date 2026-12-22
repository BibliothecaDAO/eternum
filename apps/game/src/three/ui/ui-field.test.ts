import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { fieldsOf } from "./ui-field";
import { VIEW_STYLE } from "./ui-kit";
import { APP_LOOK } from "./ui-look";
import { stack, type UiText } from "./ui-node";
import { UiView } from "./ui-view";

const { typingField, codeBoxes } = fieldsOf(APP_LOOK);
const PAGE = { width: 600, height: 400 };

let view: UiView;
let surface: HTMLElement;

const typedInto = async (value: string, caret = value.length) => {
  const input = surface.querySelector("input")!;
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
    plate: (x, _y, width) => void (width === 1 && carets.push(x)),
    ring: () => {},
    moved: (_by, draw) => draw(),
    image: () => {},
    line: (x: number, _y: number, text: string, _node: UiText) => void words.push({ text, x }),
  });
  return { words, carets };
};

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});

afterEach(() => {
  view.dispose();
  surface.remove();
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

it("makes a code's boxes narrower where there is less room", () => {
  const widthOf = (most?: number) => {
    view.show(() =>
      stack([codeBoxes({ label: "Code", value: "", length: 6, refused: false, most, onType: () => {} })], PAGE),
    );
    return surface.querySelector("input")!.style.width;
  };
  expect([widthOf(), widthOf(298), widthOf(500)]).toEqual(["328px", "298px", "328px"]);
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
