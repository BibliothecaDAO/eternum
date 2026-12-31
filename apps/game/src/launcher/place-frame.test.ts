import { languages } from "@bibliothecadao/types";
import { chooseLanguage } from "@/language";
import { beforeEach, expect, it } from "vitest";

import { PROFILE_PATH } from "@/shell/profile/settings-route";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import { stoodAt } from "@/testing/stood-at";
import { APP_LOOK } from "@/three/ui/ui-look";
import { stack } from "@/three/ui/ui-node";
import { PLACE_BAR, words } from "@/ui/design-system/kit/words";

import { placeOnBar, STACK_GAP } from "./place-frame";
import { HOME_PATH } from "./places-route";

beforeEach(giveTestPageAnInterfaceSurface);

const SCREENS = [
  { width: 360, height: 740, phone: true },
  { width: 1440, height: 900, phone: false },
  { width: 844, height: 390, phone: true },
  { width: 820, height: 1100, phone: true },
  { width: 1100, height: 820, phone: false },
];

const destinations = (surface: HTMLElement) =>
  nonEmpty([...surface.querySelectorAll<HTMLElement>('[role="navigation"] a')]).sort(
    (a, b) => stoodAt(a).left - stoodAt(b).left,
  );

it.each(languages)("shows every phone destination in full in %s", async (language) => {
  await chooseLanguage(language);
  const bar = placeOnBar(
    { ways: WAYS, purse: null, chosen: WAYS.doors.skins.href, body: () => [] },
    { width: 360, height: 591, phone: true },
  );
  const { surface, clear } = drawPart(APP_LOOK, bar);
  try {
    expect(destinations(surface).map((link) => link.textContent)).toEqual(
      PLACE_BAR.inOrder.map((name) => words.placeBar[name]),
    );
    expect(surface.querySelector('[role="navigation"] [data-cut-words]')).toBeNull();
  } finally {
    clear();
    await chooseLanguage("en");
  }
});

it.each(SCREENS)("leads home from the middle of the bar of every place, at $width wide", (screen) => {
  const { surface, clear } = drawPart(
    APP_LOOK,
    placeOnBar({ ways: WAYS, purse: null, chosen: WAYS.doors.shop.href, body: () => [] }, screen),
  );
  const links = destinations(surface);
  const expected = screen.phone ? PLACE_BAR.inOrder.map((name) => words.placeBar[name]) : [words.launcherVictory.home];
  expect(links.map((link) => link.textContent)).toEqual(expected);
  if (screen.phone)
    expect(links.at(-1)?.getAttribute("aria-label")).toBe(`${words.placeBar.chat}, ${WAYS.doors.chat.count}`);
  if (!screen.phone) {
    const corners = [WAYS.inbox, WAYS.settings, WAYS.about].map(({ href }) =>
      stoodAt(surface.querySelector<HTMLElement>(`a[href="${href}"]`)!),
    );
    expect(corners[0]!.right).toBeLessThanOrEqual(corners[1]!.left);
    expect(corners[1]!.right).toBeLessThanOrEqual(corners[2]!.left);
    expect(corners[2]!.foot).toBeLessThan(100);
  }
  const home = links.find(({ textContent }) => textContent === words.launcherVictory.home)!;
  WAYS.follow.mockClear();
  home.click();
  expect(WAYS.follow.mock.calls).toEqual([[HOME_PATH]]);
  expect(links.map(({ textContent }) => textContent)).not.toContain(words.app.play);
  clear();
});

it.each(SCREENS)("stands a place's panel right above the tile that leads home, at $width wide", (screen) => {
  const { surface, clear } = drawPart(
    APP_LOOK,
    placeOnBar(
      {
        ways: WAYS,
        purse: null,
        body: ({ top, foot }) => [
          stack([], {
            width: screen.width,
            height: foot - top,
            offset: [0, top],
            element: { tag: "section", label: "Panel" },
          }),
        ],
      },
      screen,
    ),
  );
  const links = [...surface.querySelectorAll<HTMLElement>('[role="navigation"] a')];
  const home = links.find(({ textContent }) => textContent === words.launcherVictory.home)!;
  const panel = surface.querySelector<HTMLElement>('[aria-label="Panel"]')!;
  expect(stoodAt(home).top - stoodAt(panel).foot).toBe(STACK_GAP);
  clear();
});

it.each([
  { opened: "about", screen: SCREENS[1]!, place: "the Shop", stands: { chosen: WAYS.doors.shop.href } },
  { opened: "chat", screen: SCREENS[0]!, place: "the Shop", stands: { chosen: WAYS.doors.shop.href } },
  { opened: "about", screen: SCREENS[1]!, place: "the Great Hall", stands: { inHall: true } },
  { opened: "chat", screen: SCREENS[0]!, place: "the Great Hall", stands: { inHall: true } },
] as const)("lights one door alone when $opened is open over $place, whose door leads back to it", (stand) => {
  const { opened, screen, stands } = stand;
  const door = opened === "about" ? WAYS.about : WAYS.doors.chat;
  const litDoor = { ...door, isOpen: true };
  const ways = opened === "about" ? { ...WAYS, about: litDoor } : { ...WAYS, doors: { ...WAYS.doors, chat: litDoor } };
  const { surface, clear } = drawPart(APP_LOOK, placeOnBar({ ways, purse: null, ...stands, body: () => [] }, screen));
  const links = nonEmpty([...surface.querySelectorAll<HTMLElement>("a")]);
  const lit = links.filter((link) => link.matches('[aria-current="page"],[aria-expanded="true"]'));
  expect(lit.map((link) => link.getAttribute("href"))).toEqual([door.href]);
  const hrefs = links.map((link) => link.getAttribute("href"));
  if ("chosen" in stands && !screen.phone) expect(hrefs).not.toContain(stands.chosen);
  else expect(hrefs).toContain("chosen" in stands ? stands.chosen : PROFILE_PATH);
  clear();
});

it.each([
  { isOpen: true, screen: SCREENS[0]!, stands: false },
  { isOpen: false, screen: SCREENS[0]!, stands: true },
  { isOpen: true, screen: SCREENS[1]!, stands: true },
])("puts a place's panel away on a phone alone, and only while chat is open: $isOpen at $screen.width wide", (seen) => {
  const { isOpen, screen, stands } = seen;
  const doors = { ...WAYS.doors, chat: { ...WAYS.doors.chat, isOpen } };
  const panel = stack([], { width: 100, height: 100, element: { tag: "section", label: "Panel" } });
  const { surface, clear } = drawPart(
    APP_LOOK,
    placeOnBar({ ways: { ...WAYS, doors }, purse: null, body: () => [panel] }, screen),
  );
  expect(surface.querySelector('[aria-label="Panel"]') !== null).toBe(stands);
  expect(surface.querySelector('[role="navigation"]')).not.toBeNull();
  clear();
});
