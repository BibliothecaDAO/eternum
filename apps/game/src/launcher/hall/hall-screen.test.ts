import { beforeAll, expect, it } from "vitest";

import { ageOf } from "@/shell/play/ages";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { heightWithin } from "@/three/ui/ui-layout";
import type { UiBox } from "@/three/ui/ui-node";

import { type HallLinks, type HallPage, hallScreen } from "./hall-screen";
import type { HallInvite } from "./use-hall-invite";

beforeAll(giveTestPageAnInterfaceSurface);

const nothing = () => {};
const LINKS: HallLinks = {
  open: nothing,
  showRealms: nothing,
  linkWallet: null,
  changeBackup: nothing,
  sendLords: null,
  askCode: nothing,
  createRealm: nothing,
  check: nothing,
};
const WIN = {
  title: "Season 1",
  ended: "13 Dec",
  painting: ageOf("frontier").painting,
  place: "18th",
  isPodium: false,
  lords: null,
  href: "/results/0x1-1",
};
const winsOf = (count: number): HallPage => ({
  tab: "wins",
  own: true,
  wins: { state: "played", wins: Array.from({ length: count }, (_, at) => ({ ...WIN, key: String(at) })) },
});
const UNMADE: HallInvite = {
  link: {
    link: undefined,
    code: undefined,
    aspect: undefined,
    url: () => "",
    posted: () => undefined,
    publish: async () => {},
    failed: false,
    retry: () => undefined,
  },
  isMaking: true,
  copying: { copy: nothing, copied: () => false, failed: false },
  joined: null,
};
const PAGES: HallPage[] = [
  winsOf(1),
  winsOf(20),
  { tab: "friends", friends: { friends: null, online: 0, earned: null, leader: null, retry: null }, invite: UNMADE },
];

const TABS = { shown: ["you", "wins", "wallet", "friends"] as const, choose: nothing, online: 0, prizeWaits: false };
const COMPUTER = { width: 1440, height: 900, phone: false };
const PHONE = { width: 390, height: 844, phone: true };

const panelOf = (page: HallPage, size: typeof COMPUTER): UiBox =>
  (hallScreen(page, TABS, LINKS, size).children as UiBox[])[0]!;
const panelHeights = (size: typeof COMPUTER) => PAGES.map((page) => heightWithin(panelOf(page, size), 440));

const listIn = (box: UiBox): UiBox | undefined =>
  box.scroll ? box : (box.children as (UiBox | null)[]).flatMap((child) => (child?.children && listIn(child)) || [])[0];
const roomAroundTheList = (size: typeof COMPUTER) => {
  const panel = panelOf(winsOf(20), size);
  return heightWithin(panel, 440) - heightWithin(listIn(panel)!, 416);
};

it("keeps one height on a computer whatever the tab holds, so the tabs stay under the pointer", () => {
  const [first, ...others] = panelHeights(COMPUTER);
  expect(first).toBeGreaterThan(380);
  expect(others).toEqual([first, first]);
});

it("takes only the room it needs on a phone", () => {
  const [one, twenty] = panelHeights(PHONE);
  expect(one).toBeLessThan(twenty!);
});

it("runs a long list down to the panel's foot on a computer as on a phone, when no button stands under it", () => {
  expect(roomAroundTheList(COMPUTER)).toBe(roomAroundTheList(PHONE));
});
