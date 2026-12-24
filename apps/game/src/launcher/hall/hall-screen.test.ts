import { canonicalRealm } from "@bibliothecadao/eternum";
import { formatOrdinal, gloryTiers, orders } from "@bibliothecadao/types";
import { beforeAll, expect, it } from "vitest";

import { picturesCutByTheirList } from "@/testing/cut-pictures";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";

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
  allegiance: null,
  order,
  endedSeason: null,
  sealed: false,
  gloryRank,
  partners: [],
  place: formatOrdinal(727),
  glory: "2,430",
  realm: { name: canonicalRealm(1).name, rank: null },
});
const NO_LINKS = {
  open: () => {},
  showRealms: () => {},
  linkWallet: null,
  sendLords: null,
  changeBackup: () => {},
  askCode: () => {},
  createRealm: () => {},
  check: () => {},
};

beforeAll(giveTestPageAnInterfaceSurface);

it.each(
  gloryTiers.flatMap(({ id: rank }) =>
    SCREENS.flatMap((screen) =>
      Object.entries(ORDERS).map(([told, order]) => ({ rank, screen, width: screen.width, told, order })),
    ),
  ),
)("shows the $rank ring whole at $width wide, with $told", ({ rank, screen, order }) => {
  const hall = hallScreen(
    { tab: "you", player: playerInSeason(rank, order), realms: null },
    { shown: ["you", "wins", "wallet", "friends"], choose: () => {}, online: 0, prizeWaits: false },
    NO_LINKS,
    { purse: null, ways: WAYS },
    screen,
  );
  expect(picturesCutByTheirList(hall, screen)).toEqual([]);
});
