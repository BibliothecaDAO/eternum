import { act, useState } from "react";
import { useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { leaveLauncherPages, openLauncherPage, press } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { PLACE_TITLES } from "./place-titles";
import { PlaceWait } from "./place-wait";
import * as standing from "./standing";
import { smallWindow } from "./windows/small-window";
import { useSmallWindow } from "./windows/window-slot";

const ISLANDS = "/islands";
const SHOP = "/shop";

const Islands = () => {
  const navigate = useNavigate();
  return <button onClick={() => navigate(SHOP)}>{words.app.shop}</button>;
};

const PLACES = {
  "/": <h1>{words.launcherVictory.home}</h1>,
  [ISLANDS]: <Islands />,
  [SHOP]: <PlaceWait name="shop" />,
};

const presses = (page: HTMLElement) => [...page.querySelectorAll("button, a")].map((button) => button.textContent);
const waitForShop = async () => {
  const { page } = await openLauncherPage(PLACES, { at: ISLANDS, width: 390, land: false });
  await press(page, words.app.shop);
  return page;
};

beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
  await leaveLauncherPages();
  standing.useStandingPlace.setState(standing.useStandingPlace.getInitialState());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const pressEscape = () =>
  act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

it("names the place that loads and offers Back alone, from its first frame", async () => {
  const page = await waitForShop();
  expect(page.querySelector("h1")?.textContent).toBe(words.app.shop.toUpperCase());
  expect(presses(page)).toEqual([words.back]);
  await act(async () => vi.advanceTimersByTime(1_000));
  expect(presses(page)).toEqual([words.back]);
});

it.each([
  ["its press", (page: HTMLElement) => press(page, words.back)],
  ["Escape", pressEscape],
])("goes back to the place the player left, by %s", async (_, goBack) => {
  const page = await waitForShop();
  await goBack(page);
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

it("offers no Back where home itself loads and nothing was left", async () => {
  const { page } = await openLauncherPage({ "/": <PlaceWait name="home" /> }, { at: "/", width: 390, land: false });
  expect(page.querySelector("h1")).not.toBeNull();
  expect(presses(page)).toEqual([]);
});

const AskOverTheWait = () => {
  const [asks, setAsks] = useState(true);
  return (
    <>
      <PlaceWait name="founding" />
      {asks && <Ask close={() => setAsks(false)} />}
    </>
  );
};
const Ask = ({ close }: { close: () => void }) => {
  useSmallWindow(smallWindow({ title: words.aspectStep.title, close, body: () => [] }));
  return null;
};

it("leaves the page to a window over it: the first Escape closes the window, the next goes back", async () => {
  const { page } = await openLauncherPage(
    { ...PLACES, [SHOP]: <AskOverTheWait /> },
    { at: ISLANDS, width: 1440, land: false },
  );
  await press(page, words.app.shop);
  const title = PLACE_TITLES.founding.toUpperCase();
  expect(page.textContent).toContain(words.aspectStep.title);
  expect(page.textContent).not.toContain(title);
  await pressEscape();
  expect(page.textContent).not.toContain(words.aspectStep.title);
  expect(page.textContent).toContain(title);
  await pressEscape();
  expect(presses(page)).toEqual([words.app.shop]);
});
