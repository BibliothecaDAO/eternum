import { SHARE_PATH } from "@realms-world/identity";

import { COSMETICS_PATH } from "./cosmetics/cosmetics-route";
import { WHATS_NEW_PATH } from "./news/news-route";
import { PREREGISTRATION_RULES_PATH } from "./play/preregistration-route";
import { ACCOUNT_DELETION_PAGE, PROFILE_PATH } from "./profile/settings-route";
import { REFERRALS_PATH } from "./referrals/referrals-route";
import { FRAGMENTS_PATH } from "./shop/fragments-route";

export const SHELL_ROUTE_PATHS = {
  play: "/",
  islands: "/islands",
  "next-season": "/next-season",
  "shared-link": `${SHARE_PATH}/:code`,
  season: "/season",
  results: "/results/:id",
  profile: PROFILE_PATH,
  cosmetics: COSMETICS_PATH,
  referrals: REFERRALS_PATH,
  shop: FRAGMENTS_PATH,
  player: "/p/:player",
  news: WHATS_NEW_PATH,
  chat: "/chat",
  "preregistration-rules": PREREGISTRATION_RULES_PATH,
  terms: "/terms",
  privacy: "/privacy",
  "account-delete": ACCOUNT_DELETION_PAGE,
  credits: "/credits",
} as const;

export type ShellRouteKey = keyof typeof SHELL_ROUTE_PATHS;
