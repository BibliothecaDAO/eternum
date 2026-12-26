import { CHAT_PATH } from "@bibliothecadao/notifications";
import type { Location } from "react-router-dom";

import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { DELETE_ACCOUNT_PATH, DEVICES_PATH, SETTINGS_PATH, WALLET_PATH } from "@/shell/profile/settings-route";
import { nextOf } from "@/shell/return-path";

import type { SettingsFold } from "./settings-sheet";

type AddressedWindow =
  | { kind: "chat" }
  | { kind: "news" }
  | { kind: "prizes"; next: string }
  | { kind: "settings"; fold?: SettingsFold };

const WINDOW_BY_ADDRESS: Readonly<Record<string, AddressedWindow>> = {
  [CHAT_PATH]: { kind: "chat" },
  [WHATS_NEW_PATH]: { kind: "news" },
  [SETTINGS_PATH]: { kind: "settings" },
  [DEVICES_PATH]: { kind: "settings", fold: "devices" },
  [DELETE_ACCOUNT_PATH]: { kind: "settings", fold: "deletion" },
};

type Address = Pick<Location, "pathname" | "search" | "hash">;

export const windowAt = ({ pathname, search, hash }: Address): AddressedWindow | null =>
  WINDOW_BY_ADDRESS[pathname] ?? WINDOW_BY_ADDRESS[`${pathname}${hash}`] ?? prizesAskedAt({ pathname, search, hash });

const prizesAskedAt = ({ pathname, search, hash }: Address): AddressedWindow | null => {
  const next = nextOf(search);
  return next !== null && `${pathname}${hash}` === WALLET_PATH ? { kind: "prizes", next } : null;
};
