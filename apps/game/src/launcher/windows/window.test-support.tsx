import { act, type ReactNode } from "react";

import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { buttonSaying, openLauncherPage, press } from "@/testing/launcher-page";

export const openWindowInTestPage = async (window: ReactNode, at = "/") => {
  standGameInterfaceInTestPage();
  const { leave } = await openLauncherPage({ "*": window }, { at, width: 390 });
  const dialog = () => [...document.body.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1) ?? null;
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
    close: leave,
  };
};
