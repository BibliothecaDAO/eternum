import { COSMETICS_HASH } from "../cosmetics/cosmetics-route";
import { safeNextPath } from "../return-path";

export type ProfileHubTab = "overview" | "cosmetics" | "wallet" | "settings";

export const PROFILE_PATH = "/profile";
const WALLET_HASH = "#wallet";
export const WALLET_PATH = `${PROFILE_PATH}${WALLET_HASH}`;
export const DEVICES_PATH = `${PROFILE_PATH}#devices`;
const PURCHASES_ID = "purchases";
export const PURCHASES_HASH = `${PROFILE_PATH}#${PURCHASES_ID}`.slice(PROFILE_PATH.length);
const DELETE_ACCOUNT_ID = "delete-account";
export const DELETE_ACCOUNT_PATH = `${PROFILE_PATH}#${DELETE_ACCOUNT_ID}`;
export const ACCOUNT_DELETION_PAGE = "/account/delete";

export const PROFILE_TAB_HASH: Record<ProfileHubTab, string> = {
  overview: "#realms",
  cosmetics: COSMETICS_HASH,
  wallet: WALLET_HASH,
  settings: "#settings",
};

export const linkWalletHref = (next: string): string =>
  `${PROFILE_PATH}?next=${encodeURIComponent(safeNextPath(next))}${WALLET_HASH}`;
