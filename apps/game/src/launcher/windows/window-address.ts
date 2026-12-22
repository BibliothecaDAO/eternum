import { CHAT_PATH } from "@bibliothecadao/notifications";
import type { Location } from "react-router-dom";

import { WHATS_NEW_PATH } from "@/shell/news/news-route";
import { DELETE_ACCOUNT_PATH, DEVICES_PATH, PROFILE_PATH, PROFILE_TAB_HASH } from "@/shell/profile/settings-route";

import type { SettingsPart } from "./settings-menu";

export type AddressedWindow = { kind: "chat" } | { kind: "news" } | { kind: "settings"; part: SettingsPart | "menu" };

const WINDOW_BY_ADDRESS: Readonly<Record<string, AddressedWindow>> = {
  [CHAT_PATH]: { kind: "chat" },
  [WHATS_NEW_PATH]: { kind: "news" },
  [`${PROFILE_PATH}${PROFILE_TAB_HASH.settings}`]: { kind: "settings", part: "menu" },
  [DEVICES_PATH]: { kind: "settings", part: "devices" },
  [DELETE_ACCOUNT_PATH]: { kind: "settings", part: "deletion" },
};

export const windowAt = ({ pathname, hash }: Pick<Location, "pathname" | "hash">): AddressedWindow | null =>
  WINDOW_BY_ADDRESS[pathname] ?? WINDOW_BY_ADDRESS[`${pathname}${hash}`] ?? null;
