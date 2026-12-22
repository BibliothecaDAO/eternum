import { QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import { appQueryClient } from "@/runtime/query-client";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";

export const openWindowInTestPage = async (window: ReactNode, at = "/") => {
  standGameInterfaceInTestPage();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={appQueryClient}>
        <MemoryRouter initialEntries={[at]}>{window}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const dialog = () => [...document.body.querySelectorAll<HTMLElement>('[role="dialog"]')].at(-1) ?? null;
  const button = (name: string) =>
    [...(dialog()?.querySelectorAll("button") ?? [])].find(
      (each) => each.textContent === name || each.getAttribute("aria-label") === name,
    );
  const buttonWith = (name: string) =>
    [...(dialog()?.querySelectorAll("button") ?? [])].find((each) => each.textContent?.includes(name));
  const click = (target: HTMLElement) =>
    act(async () => (target.matches("button, a") ? target : target.querySelector<HTMLElement>("button, a")!).click());
  const field = (label: string) => dialog()?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  return {
    dialog,
    button,
    buttonWith,
    click,
    field,
    title: () => dialog()?.getAttribute("aria-label") ?? null,
    text: () => dialog()?.textContent ?? "",
    press: (name: string) => click(button(name)!),
    type: (label: string, value: string) =>
      act(async () => {
        const input = field(label)!;
        input.value = value;
        input.setSelectionRange(value.length, value.length);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    close: () =>
      act(async () => {
        root.unmount();
        container.remove();
        appQueryClient.clear();
      }),
  };
};
