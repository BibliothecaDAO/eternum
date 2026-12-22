import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The Feed's unread count, as the game's important stories make it; two arrived since it was last read.
vi.mock("@/ui/features/event-feed/quick-feed", async (original) => ({
  ...(await original<typeof import("@/ui/features/event-feed/quick-feed")>()),
  useUnreadImportantCount: (open: boolean) => (open ? 0 : 2),
}));

import { FrontierPlaces } from "./frontier-desktop";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("offers a desktop's places in order, each a panel its press opens and a second press closes", () => {
  const onSurface = vi.fn();
  const places = (surface: "feed" | "season" | null) => {
    act(() => root.render(<FrontierPlaces surface={surface} onSurface={onSurface} />));
    return [...host.querySelectorAll("nav button")] as HTMLButtonElement[];
  };
  const closed = places(null);
  expect(
    closed.map((button) => [button.textContent?.replace(/\d/g, ""), button.getAttribute("aria-selected")]),
  ).toEqual([
    ["Research", "false"],
    ["Feed", "false"],
    ["Season", "false"],
    ["Settings", "false"],
  ]);
  expect(closed[1].textContent).toContain("2");
  act(() => closed[1].click());
  expect(onSurface).toHaveBeenLastCalledWith("feed");
  const feed = places("feed");
  expect(feed[1].getAttribute("aria-selected")).toBe("true");
  expect(feed[1].textContent).not.toContain("2");
  act(() => feed[1].click());
  expect(onSurface).toHaveBeenLastCalledWith(null);
});
