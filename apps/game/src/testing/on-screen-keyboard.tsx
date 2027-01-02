import { act } from "react";

import { useKeyboardInset } from "@/hooks/use-keyboard-inset";

/** Reads the keyboard as the app's root does: mount it beside what is tested. */
export const KeyboardReader = () => {
  useKeyboardInset();
  return null;
};

/** The part of the page a player sees, which an on-screen keyboard over its foot shortens. */
export const giveTestPageAKeyboard = (pageHeight: number) => {
  const visual = Object.assign(new EventTarget(), { height: pageHeight, offsetTop: 0, scale: 1 });
  let page = pageHeight;
  let keyboard = 0;
  Object.defineProperty(window, "visualViewport", { configurable: true, value: visual });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, get: () => page });
  const tell = () =>
    act(async () => {
      visual.height = page - keyboard;
      visual.dispatchEvent(new Event("resize"));
    });
  return {
    raise: (height: number) => {
      keyboard = height;
      return tell();
    },
    sizePage: (height: number) => {
      page = height;
      return tell();
    },
    putAway: () => {
      Reflect.deleteProperty(window, "visualViewport");
      Reflect.deleteProperty(document.documentElement, "clientHeight");
    },
  };
};
