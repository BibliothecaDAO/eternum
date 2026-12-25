import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { openWindowInTestPage } from "@/testing/small-window";
import { buttonSaying, openLauncherPage } from "@/testing/launcher-page";
import { gameLayers, launcherLayers, forwardLayers } from "@/three/game-ui/game-layers";
import { button, typingField } from "@/three/ui/ui-kit";
import { stack } from "@/three/ui/ui-node";
import { wornSkin } from "@/three/ui/worn-skin";

import { usePlaceView } from "./use-place-view";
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

const NOTCH = 47;
const HOME_BAR = 34;

const holdAPhoneWithANotch = () => {
  vi.spyOn(window, "getComputedStyle").mockReturnValue({
    paddingTop: `${NOTCH}px`,
    paddingBottom: `${HOME_BAR}px`,
  } as CSSStyleDeclaration);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    ...new DOMRect(),
    top: 0,
    bottom: window.innerHeight,
  } as DOMRect);
};

const topOf = (placed: HTMLElement) => {
  let top = 0;
  for (let at: HTMLElement | null = placed; at?.style.top; at = at.parentElement) top += parseFloat(at.style.top);
  return top;
};

const Corners = () => {
  usePlaceView(({ width, height }) =>
    stack(
      [
        stack([button("Back", () => {})], { width, height }),
        stack([button("Play", () => {})], { width, height, align: "end" }),
      ],
      { width, height },
    ),
  );
  return null;
};

it("draws a place clear of the phone's notch and home bar", async () => {
  await page.close();
  const at = async () => {
    const { page: shown, leave } = await openLauncherPage({ "*": <Corners /> }, { at: "/", width: 390, land: false });
    const [back, play] = ["Back", "Play"].map((said) => buttonSaying(shown, said)!);
    const found = { back: topOf(back!), playFoot: topOf(play!) + parseFloat(play!.style.height) };
    await leave();
    return found;
  };
  const flat = await at();
  holdAPhoneWithANotch();
  const notched = await at();
  vi.restoreAllMocks();
  expect(notched).toEqual({ back: flat.back + NOTCH, playFoot: flat.playFoot - HOME_BAR });
});

const seen = { place: "", window: "", act: "" };
const dressOf = () =>
  button("Go", () => {})
    .paint!.rendered!.url.split("/")
    .at(-2)!;

const Dressed = () => {
  usePlaceView(() => {
    seen.place = dressOf();
    return stack([]);
  });
  seen.act = dressOf();
  useSmallWindow(
    smallWindow({
      title: "Dressed",
      body: () => {
        seen.window = dressOf();
        return [];
      },
    }),
  );
  return null;
};

it("dresses a place as the launcher always, and a window as where the player stands", async () => {
  await page.close();
  const { draw, leave } = await openLauncherPage({ "*": <Dressed /> }, { at: "/", width: 390, land: false });
  const atHome = { ...seen };
  wornSkin.standIn("match");
  await act(async () => forwardLayers.bring(gameLayers));
  await draw();
  const inAMatch = { ...seen };
  wornSkin.standIn("launcher");
  await act(async () => forwardLayers.bring(launcherLayers));
  await leave();
  expect(atHome).toEqual({ place: "launcher", window: "launcher", act: "launcher" });
  expect(inAMatch).toEqual({ place: "launcher", window: "match", act: "match" });
});

it("stands a small window above the phone's home bar", async () => {
  const flat = foot();
  await page.close();
  holdAPhoneWithANotch();
  page = await openWindowInTestPage(<Letter />);
  const lifted = foot();
  vi.restoreAllMocks();
  expect(lifted).toBe(flat - HOME_BAR);
});
