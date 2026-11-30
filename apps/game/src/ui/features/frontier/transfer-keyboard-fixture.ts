import { act } from "react";

/** jsdom dispatches the key events but leaves the native button's Enter activation to the test. */
export function pressFocusedEnter() {
  const button = document.activeElement;
  if (!(button instanceof HTMLButtonElement)) throw new Error("Enter requires a focused button");
  act(() => {
    if (button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))) {
      button.click();
    }
    button.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
  });
}
