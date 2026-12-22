import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { appQueryClient } from "@/runtime/query-client";
import { openLauncherPage } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { ConnectionNotice } from "./connection-notice";
import { useStandingPlace } from "./standing";

const told = () => [...document.querySelectorAll('[role="status"]')].map((notice) => notice.textContent);
const connection = (onLine: boolean) =>
  act(async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(onLine);
    window.dispatchEvent(new Event(onLine ? "online" : "offline"));
  });

afterEach(() => {
  vi.restoreAllMocks();
  useStandingPlace.setState({ standing: null });
});

it("says it reconnects over a place while the connection is gone, then leaves and reads the open page again", async () => {
  const read = vi.spyOn(appQueryClient, "refetchQueries").mockResolvedValue();
  const place = {} as NonNullable<ReturnType<typeof useStandingPlace.getState>["standing"]>["place"];
  useStandingPlace.setState({ standing: { name: "hall", place } });
  const { leave } = await openLauncherPage({ "*": <ConnectionNotice /> }, { at: "/", width: 390 });
  expect(told()).toEqual([]);
  await connection(false);
  expect(told()).toEqual([words.offlineBanner.reconnecting]);
  expect(read).not.toHaveBeenCalled();
  await connection(true);
  expect(told()).toEqual([]);
  expect(read.mock.calls).toEqual([[{ type: "active" }]]);
  await leave();
});
