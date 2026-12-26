import { canonicalRealm } from "@bibliothecadao/eternum";
import { aspectName, aspects, formatOrdinal, gloryTiers, orders, rankName } from "@bibliothecadao/types";
import sharp from "sharp";
import { beforeAll, expect, it } from "vitest";

import { picturesCutByTheirList } from "@/testing/cut-pictures";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { WAYS } from "@/testing/place-ways";
import { rankRing } from "@/three/constants/kit-pictures";

import { hallScreen } from "./hall-screen";
import type { HallPlayer } from "./use-hall-you";

const SCREENS = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1440, height: 900, phone: false },
];
const ORDERS = { "their Order": orders[0]!, "no Order": null };

const playerInSeason = (gloryRank: HallPlayer["gloryRank"], order: HallPlayer["order"]): HallPlayer => ({
  own: true,
  name: "Maelis",
  portraitUrl: null,
  aspect: null,
  allegiance: [],
  order,
  endedSeason: null,
  sealed: false,
  gloryRank,
  partners: [],
  place: formatOrdinal(727),
  glory: "2,430",
  realm: { name: canonicalRealm(1).name, rank: null },
});
const airOverRings = new Map<string, number>();
const measureAirOver = async (url: string) => {
  const { data, info } = await sharp(`public${url.split("?")[0]}`)
    .extractChannel("alpha")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const firstDrawn = data.findIndex((alpha) => alpha > 8);
  airOverRings.set(url, Math.floor(firstDrawn / info.width) / info.height);
};
const NO_LINKS = {
  open: () => {},
  folds: { open: null, toggle: () => {} },
  linkWallet: null,
  sendLords: null,
  changeBackup: () => {},
  askCode: () => {},
  createRealm: () => {},
  check: () => {},
};

beforeAll(async () => {
  giveTestPageAnInterfaceSurface();
  await Promise.all(gloryTiers.map(({ id }) => measureAirOver(rankRing(id, "large"))));
});

it.each(
  gloryTiers.flatMap(({ id: rank }) =>
    SCREENS.flatMap((screen) =>
      Object.entries(ORDERS).map(([told, order]) => ({ rank, screen, width: screen.width, told, order })),
    ),
  ),
)("shows the $rank ring whole at $width wide, with $told", ({ rank, screen, order }) => {
  const hall = hallScreen(
    { tab: "you", player: playerInSeason(rank, order), realms: null },
    { shown: ["you", "wins", "wallet", "friends"], choose: () => {}, fresh: 0, lordsWaiting: null },
    NO_LINKS,
    { purse: null, ways: WAYS, hasLanded: true },
    screen,
  );
  expect(picturesCutByTheirList(hall, screen, (url) => airOverRings.get(url) ?? 0)).toEqual([]);
});

it.each(
  SCREENS.filter(({ phone }) => phone).flatMap((screen) =>
    aspects.map(({ id }) => ({ screen, width: screen.width, id })),
  ),
)("writes Faction $id and the Realm's rank whole on a line each at $width wide", ({ screen, id }) => {
  const said = [aspectName(id), rankName(0)];
  const hall = hallScreen(
    {
      tab: "you",
      player: { ...playerInSeason(gloryTiers[0]!.id, orders[0]!), aspect: id, allegiance: said, sealed: true },
      realms: null,
    },
    { shown: ["you", "wins", "wallet", "friends"], choose: () => {}, fresh: 0, lordsWaiting: null },
    NO_LINKS,
    { purse: null, ways: WAYS, hasLanded: true },
    screen,
  );
  const written = laidOutLines(hall, screen.width).filter(({ value }) => said.includes(value));
  expect(written.map(({ lines }) => lines)).toEqual(said.map((line) => [line]));
});
