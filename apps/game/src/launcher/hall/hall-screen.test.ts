import { beforeAll, expect, it } from "vitest";

import { ageOf } from "@/shell/play/ages";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { heightWithin } from "@/three/ui/ui-layout";
import type { UiBox } from "@/three/ui/ui-node";

import { type HallLinks, type HallPage, hallScreen } from "./hall-screen";

beforeAll(giveTestPageAnInterfaceSurface);

const nothing = () => {};
const LINKS: HallLinks = {
  open: nothing,
  showRealms: nothing,
  linkWallet: null,
  changeBackup: nothing,
  sendLords: null,
  invite: nothing,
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
const PAGES: HallPage[] = [
  winsOf(1),
  winsOf(20),
  { tab: "friends", friends: { friends: null, online: 0, earned: null, leader: null, retry: null } },
];

const panelHeights = (size: { width: number; height: number; phone: boolean }) =>
  PAGES.map((page) => {
    const tabs = {
      shown: ["you", "wins", "wallet", "friends"] as const,
      choose: nothing,
      online: 0,
      prizeWaits: false,
    };
    const [panel] = hallScreen(page, tabs, LINKS, size).children as UiBox[];
    return heightWithin(panel!, 440);
  });

it("keeps one height on a computer whatever the tab holds, so the tabs stay under the pointer", () => {
  const [first, ...others] = panelHeights({ width: 1440, height: 900, phone: false });
  expect(first).toBeGreaterThan(380);
  expect(others).toEqual([first, first]);
});

it("takes only the room it needs on a phone", () => {
  const [one, twenty] = panelHeights({ width: 390, height: 844, phone: true });
  expect(one).toBeLessThan(twenty!);
});
