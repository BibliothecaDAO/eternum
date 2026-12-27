import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { useAlertsAttention } from "@/pwa/alerts-attention";
import { appQueryClient } from "@/runtime/query-client";
import { openLauncherPage } from "@/testing/launcher-page";
import { WAYS } from "@/testing/place-ways";
import { areApart, stoodAt } from "@/testing/stood-at";
import type { PlaceScreen } from "@/three/launcher/place";
import { TONE, TYPE } from "@/three/ui/ui-kit";
import { text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { ownHallPlace } from "./hall/hall-place";
import { PlaceNotices } from "./place-notices";
import { type StandingPlace, useStandingPlace } from "./standing";
import { usePlaceView } from "./use-place-view";

const told = () => [...document.querySelectorAll('[role="status"]')].map((notice) => notice.textContent);
const connection = (onLine: boolean) =>
  act(async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(onLine);
    window.dispatchEvent(new Event(onLine ? "online" : "offline"));
  });

afterEach(() => {
  vi.restoreAllMocks();
  useStandingPlace.setState({ standing: null });
  useAlertsAttention.setState({ retry: null });
});

it("says it reconnects over a place while the connection is gone, then leaves and reads the open page again", async () => {
  const read = vi.spyOn(appQueryClient, "refetchQueries").mockResolvedValue();
  const place = {} as StandingPlace["place"];
  useStandingPlace.setState({ standing: { name: "hall", place } });
  const { leave } = await openLauncherPage({ "*": <PlaceNotices /> }, { at: "/", width: 390 });
  expect(told()).toEqual([]);
  await connection(false);
  expect(told()).toEqual([words.offlineBanner.reconnecting]);
  expect(read).not.toHaveBeenCalled();
  await connection(true);
  expect(told()).toEqual([]);
  expect(read.mock.calls).toEqual([[{ type: "active" }]]);
  await leave();
});

const TABS = Array.from({ length: 5 }, (_, tab) => `Tab ${tab}`);
const LONG_PANE = {
  shown: "wallet",
  rows: Array.from({ length: 40 }, (_, row) => text(`Purchase ${row}`, TYPE.strong, TONE.ink)),
};
const drawHall = (screen: PlaceScreen) =>
  ownHallPlace(
    { pane: LONG_PANE },
    {
      phone: screen.phone,
      label: words.hall.title,
      choices: TABS.map((label) => ({ key: label, label })),
      chosen: TABS[0]!,
      choose: () => {},
    },
    { purse: null, ways: WAYS, hasLanded: true },
    screen,
  );
const Hall = () => {
  usePlaceView(drawHall);
  return <PlaceNotices />;
};

it.each([390, 1440])("stands clear of the Great Hall's tabs and its longest pane at %i wide", async (width) => {
  useStandingPlace.setState({ standing: { name: "hall", place: {} as StandingPlace["place"] } });
  useAlertsAttention.setState({ retry: () => {} });
  const { page, leave } = await openLauncherPage({ "*": <Hall /> }, { at: "/", width, height: 844 });
  await connection(false);
  const all = (kind: string) => [...page.querySelectorAll<HTMLElement>(kind)];
  const notices = [...all('[role="status"]'), ...all('[role="alert"]')];
  const parts = [...all('[role="tab"]'), ...all('[data-hall="wallet"]')];
  expect([notices.length, parts.length]).toEqual([2, TABS.length + 1]);
  const covered = parts.filter((part) => notices.some((notice) => !areApart(stoodAt(notice), stoodAt(part))));
  expect(covered.map(({ textContent }) => textContent)).toEqual([]);
  await leave();
});
