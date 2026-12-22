import type { SettingsPart } from "../windows/settings-menu";
import { nextOf } from "@/shell/return-path";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import {
  DELETE_ACCOUNT_ID,
  DEVICES_PATH,
  PROFILE_PATH,
  PROFILE_TAB_HASH,
  PURCHASES_ID,
  WALLET_PATH,
} from "@/shell/profile/settings-route";

export type HallTab = "you" | "wins" | "wallet" | "friends";

export const HALL_TAB_PATH: Record<HallTab, string> = {
  you: PROFILE_PATH,
  wins: `${PROFILE_PATH}#wins`,
  wallet: WALLET_PATH,
  friends: REFERRALS_PATH,
};

const TAB_BY_HASH: Readonly<Record<string, HallTab>> = {
  [hashOf(HALL_TAB_PATH.wins)]: "wins",
  [hashOf(HALL_TAB_PATH.wallet)]: "wallet",
  [`#${PURCHASES_ID}`]: "wallet",
};

export const hallTabAt = ({ pathname, hash, search }: Pick<Location, "pathname" | "hash" | "search">): HallTab => {
  if (pathname === REFERRALS_PATH) return "friends";
  return TAB_BY_HASH[hash] ?? (nextOf(search) === null ? "you" : "wallet");
};

const SETTINGS_BY_HASH: Readonly<Record<string, SettingsPart | "menu">> = {
  [PROFILE_TAB_HASH.settings]: "menu",
  [hashOf(DEVICES_PATH)]: "devices",
  [`#${DELETE_ACCOUNT_ID}`]: "deletion",
};

export const settingsPartAt = (hash: string): SettingsPart | "menu" | null => SETTINGS_BY_HASH[hash] ?? null;

function hashOf(path: string): string {
  return path.slice(path.indexOf("#"));
}
