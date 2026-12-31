import { act, type ReactElement } from "react";

import { DrawnSheet } from "./frontier/drawn-sheet";
import { standGameInterfaceInTestPage } from "./game-interface";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press } from "./launcher-page";

export const openWindowInTestPage = async (
  window: ReactElement,
  at = "/",
  width = 390,
  ownHistory = false,
  height?: number,
) => {
  standGameInterfaceInTestPage();
  const { leave } = await openLauncherPage(
    {
      "*": (
        <>
          <DrawnSheet />
          {window}
        </>
      ),
    },
    { at, width, height, land: false, ownHistory },
  );
  const dialog = () =>
    [...document.body.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')].at(-1) ?? null;
  const field = (label: string) => dialog()?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  return {
    dialog,
    field,
    button: (said: string) => buttonSaying(dialog() ?? document.body, said),
    title: () => dialog()?.getAttribute("aria-label") ?? null,
    text: () => dialog()?.textContent ?? "",
    press: (said: string) => press(dialog()!, said),
    click: (target: HTMLElement) =>
      act(async () => (target.matches("button, a") ? target : target.querySelector<HTMLElement>("button, a")!).click()),
    type: (label: string, value: string) =>
      act(async () => {
        const input = field(label)!;
        input.value = value;
        input.setSelectionRange(value.length, value.length);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    close: async () => {
      await leave();
      await leaveLauncherPages();
    },
  };
};
