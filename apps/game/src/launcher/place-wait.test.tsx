import { act, useState } from "react";
import { useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { loadingPlace, mountBootShell } from "@/testing/boot-shell";
import { leaveLauncherPages, openLauncherPage, press, pressEscape } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { PLACE_TITLES } from "./place-titles";
import { PlaceWait } from "./place-wait";
import * as standing from "./standing";
import { smallWindow, windowBanner } from "./windows/small-window";
import { useSmallWindow } from "./windows/window-slot";

const GAMES = "/play";
const SHOP = "/shop";

const Games = () => {
  const navigate = useNavigate();
  return <button onClick={() => navigate(SHOP)}>{words.app.shop}</button>;
};

const PLACES = {
  "/": <h1>{words.launcherVictory.home}</h1>,
  [GAMES]: <Games />,
  [SHOP]: <PlaceWait name="shop" />,
};

const presses = (page: HTMLElement) => [...page.querySelectorAll("button, a")].map((button) => button.textContent);
const waitForShop = async () => {
  const { page } = await openLauncherPage(PLACES, { at: GAMES, width: 390, land: false });
  await press(page, words.app.shop);
  return page;
};

beforeEach(() => {
  vi.useFakeTimers();
  mountBootShell();
  standing.useStandingPlace.setState({ opened: true });
});
afterEach(async () => {
  await leaveLauncherPages();
  standing.useStandingPlace.setState(standing.useStandingPlace.getInitialState());
  document.getElementById("boot-shell")!.remove();
  document.documentElement.style.removeProperty("--boot-share");
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const waitLong = () => act(async () => vi.advanceTimersByTime(300));

it("shows nothing between two places that both stand, then the progress of the one that is long to load, with nothing to press", async () => {
  const page = await waitForShop();
  expect([loadingPlace(), presses(page)]).toEqual([undefined, []]);
  await waitLong();
  expect(loadingPlace()).toBe(words.app.shop);
  await act(async () => standing.useStandingPlace.setState({ share: 0.53 }));
  expect(document.documentElement.style.getPropertyValue("--boot-share")).toBe("0.53");
  expect(presses(page)).toEqual([]);
  await act(async () => vi.advanceTimersByTime(1_000));
  expect(presses(page)).toEqual([]);
});

it("goes back to the place the player left by Escape", async () => {
  const page = await waitForShop();
  await pressEscape();
  expect(presses(page)).toEqual([words.app.shop]);
});

const fail = () => act(async () => standing.useStandingPlace.setState({ trouble: "failed" }));

it("says a failed place could not load and offers the way Home beside Try again, which asks for the place again", async () => {
  const page = await waitForShop();
  expect(page.textContent).not.toContain(words.doorway.placeNotDrawn);
  await fail();
  expect(page.querySelector('[role="alert"]')?.textContent).toContain(words.doorway.placeNotDrawn);
  expect(presses(page)).toEqual([words.tryAgain, words.launcherVictory.home]);
  await press(page, words.tryAgain);
  expect(vi.mocked(standing.enterPlace).mock.calls).toEqual([["shop"]]);
});

it("leads Home from a place that failed", async () => {
  const page = await waitForShop();
  await fail();
  await press(page, words.launcherVictory.home);
  expect(page.querySelector("h1")?.textContent).toBe(words.launcherVictory.home);
  expect(presses(page)).toEqual([]);
});

it("offers no way Home where Home itself failed", async () => {
  const { page } = await openLauncherPage({ "/": <PlaceWait name="home" /> }, { at: "/", width: 390, land: false });
  await fail();
  expect(presses(page)).toEqual([words.tryAgain]);
});

const askAndWait = (order: "the wait first" | "the window first") => () => {
  const [asks, setAsks] = useState(true);
  const ask = asks && <Ask key="ask" close={() => setAsks(false)} />;
  const wait = <PlaceWait key="wait" name="founding" />;
  return order === "the wait first" ? [wait, ask] : [ask, wait];
};
const Ask = ({ close }: { close: () => void }) => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("sealed-dispatch", "mail"),
      title: words.aspectStep.title,
      close,
      body: () => [],
    }),
  );
  return null;
};

it.each([
  ["the wait first", askAndWait("the wait first")],
  ["the window first", askAndWait("the window first")],
])(
  "leaves the page to a window over it, %s: one Escape closes the window, the next goes back",
  async (_, AskOverTheWait) => {
    const { page } = await openLauncherPage(
      { ...PLACES, [SHOP]: <AskOverTheWait /> },
      { at: GAMES, width: 1440, land: false },
    );
    await press(page, words.app.shop);
    await waitLong();
    expect(page.textContent).toContain(words.aspectStep.title);
    expect(loadingPlace()).toBeUndefined();
    await pressEscape();
    expect(page.textContent).not.toContain(words.aspectStep.title);
    expect(loadingPlace()).toBe(PLACE_TITLES.founding);
    await pressEscape();
    expect(presses(page)).toEqual([words.app.shop]);
  },
);
