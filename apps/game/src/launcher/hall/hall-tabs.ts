import type { HallThing } from "@/three/launcher/hall-stands";

import { ACHIEVEMENT_PLACES_IN_ORDER } from "./hall-standings";
import { nextOf } from "@/shell/return-path";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { PROFILE_PATH, PURCHASES_HASH, WALLET_PATH } from "@/shell/profile/settings-route";

export type HallTab = "achievements" | "you" | "wins" | "wallet" | "friends";

export const HALL_TAB_PATH: Record<HallTab, string> = {
  achievements: PROFILE_PATH,
  you: `${PROFILE_PATH}#you`,
  wins: `${PROFILE_PATH}#wins`,
  wallet: WALLET_PATH,
  friends: REFERRALS_PATH,
};

const TAB_BY_HASH: Readonly<Record<string, HallTab>> = {
  [hashOf(HALL_TAB_PATH.you)]: "you",
  [hashOf(HALL_TAB_PATH.wins)]: "wins",
  [hashOf(HALL_TAB_PATH.wallet)]: "wallet",
  [PURCHASES_HASH]: "wallet",
};

export const hallTabAt = ({ pathname, hash, search }: Pick<Location, "pathname" | "hash" | "search">): HallTab => {
  if (pathname.endsWith(REFERRALS_PATH)) return "friends";
  return TAB_BY_HASH[hash] ?? (nextOf(search) === null ? "achievements" : "wallet");
};

const HALL_THINGS: readonly HallThing[] = [...ACHIEVEMENT_PLACES_IN_ORDER, "seasons"];

export const trophyPath = (thing: HallThing): string => `${PROFILE_PATH}#${thing}`;

export const trophyAt = ({ hash }: Pick<Location, "hash">): HallThing | null =>
  HALL_THINGS.find((thing) => hash === `#${thing}`) ?? null;

function hashOf(path: string): string {
  return path.slice(path.indexOf("#"));
}
