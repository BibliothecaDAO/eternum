import { useEffect } from "react";
import { expect, it, vi } from "vitest";

import { closeOnSystemBack } from "@/utils/page-layers";

import { openLauncherPage } from "./launcher-page";

const WindowOnHistory = () => {
  useEffect(() => {
    return closeOnSystemBack("window", () => () => {});
  }, []);
  return null;
};

it("leaves no step back under way for the next test to land in", async () => {
  const { leave } = await openLauncherPage({ "/": <WindowOnHistory /> }, { at: "/" });
  await vi.waitFor(() => expect(window.history.state).toEqual({ kitSheets: ["window"] }));
  await leave();
  expect(window.history.state).toBeNull();
});
