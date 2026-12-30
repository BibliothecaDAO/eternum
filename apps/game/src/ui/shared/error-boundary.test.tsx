import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { words } from "@/ui/design-system/kit/words";
import { pageNavigation } from "@/utils/page-navigation";

import { ErrorBoundary } from "./error-boundary";

let page: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  page = document.createElement("div");
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
});

const Broken = ({ cause }: { cause: Error }) => {
  throw cause;
};

it("says the game broke in place of it, and loads the page again when asked", async () => {
  const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});
  await act(async () =>
    root.render(
      <ErrorBoundary>
        <Broken cause={new Error("the renderer broke")} />
      </ErrorBoundary>,
    ),
  );
  expect(page.querySelector('[role="alert"] h1')?.textContent).toBe(words.errorScreen.failedTitle);
  const verb = page.querySelector("button")!;
  expect(verb.textContent).toBe(words.errorScreen.reloadGame);
  act(() => verb.click());
  expect(reload).toHaveBeenCalledOnce();
});
