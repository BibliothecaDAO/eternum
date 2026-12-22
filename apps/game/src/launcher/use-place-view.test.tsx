import { act } from "react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { openWindowInTestPage } from "@/testing/small-window";
import { typingField } from "@/three/ui/ui-kit";

import { smallWindow } from "./windows/small-window";
import { useSmallWindow } from "./windows/window-slot";

const SCREEN = 844;
const KEYBOARD = 336;

class Visual extends EventTarget {
  height = SCREEN;
  offsetTop = 0;
  scale = 1;
  show(height: number) {
    this.height = height;
    this.dispatchEvent(new Event("resize"));
  }
}

const Letter = () => {
  useKeyboardInset();
  useSmallWindow(
    smallWindow({
      title: "Letter",
      close: () => {},
      body: () => [typingField({ label: "Words", value: "", onType: () => {} })],
    }),
  );
  return null;
};

let visual: Visual;
let page: Awaited<ReturnType<typeof openWindowInTestPage>>;

beforeEach(async () => {
  visual = new Visual();
  Object.defineProperty(window, "visualViewport", { configurable: true, value: visual });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: SCREEN });
  page = await openWindowInTestPage(<Letter />);
});

afterEach(async () => {
  await page.close();
  Reflect.deleteProperty(window, "visualViewport");
  Reflect.deleteProperty(document.documentElement, "clientHeight");
});

const foot = () => {
  let bottom = parseFloat(page.dialog()!.style.height);
  for (let at: HTMLElement | null = page.dialog(); at?.style.top; at = at.parentElement)
    bottom += parseFloat(at.style.top);
  return bottom;
};

it("stands a small window above the phone's keyboard while the player types, and back at the foot after", async () => {
  const atRest = foot();
  await act(async () => page.field("Words")!.focus());
  await act(async () => visual.show(SCREEN - KEYBOARD));
  expect(foot()).toBe(atRest - KEYBOARD);
  await act(async () => visual.show(SCREEN));
  expect(foot()).toBe(atRest);
});
