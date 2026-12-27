import { CHAT_PATH } from "@bibliothecadao/notifications";
import type { Location } from "react-router-dom";

import { type LegalPage, legalPageAt } from "@/shell/legal-pages";
import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { DELETE_ACCOUNT_PATH, DEVICES_PATH, SETTINGS_PATH, WALLET_PATH } from "@/shell/profile/settings-route";
import { nextOf } from "@/shell/return-path";

import type { SettingsFold } from "./settings-sheet";

type AddressedWindow =
  | { kind: "chat" }
  | { kind: "news" }
  | { kind: "reading"; page: LegalPage }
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
  WINDOW_BY_ADDRESS[pathname] ??
  WINDOW_BY_ADDRESS[`${pathname}${hash}`] ??
  readingAt(pathname) ??
  prizesAskedAt({ pathname, search, hash });

const readingAt = (pathname: string): AddressedWindow | null => {
  const page = legalPageAt(pathname);
  return page && { kind: "reading", page };
};

const prizesAskedAt = ({ pathname, search, hash }: Address): AddressedWindow | null => {
  const next = nextOf(search);
  return next !== null && `${pathname}${hash}` === WALLET_PATH ? { kind: "prizes", next } : null;
};
