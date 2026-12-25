import { COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
import { matchPath } from "react-router-dom";

export const HOME_PATH = "/";
export const ISLANDS_PATH = SHELL_ROUTE_PATHS.islands;
export const NEXT_SEASON_PATH = SHELL_ROUTE_PATHS["next-season"];

const PLACE_ADDRESSES: readonly string[] = [
  SHELL_ROUTE_PATHS.play,
  ISLANDS_PATH,
  NEXT_SEASON_PATH,
  SHELL_ROUTE_PATHS["shared-link"],
  SHELL_ROUTE_PATHS.season,
  SHELL_ROUTE_PATHS.results,
  SHELL_ROUTE_PATHS.shop,
  SHELL_ROUTE_PATHS.profile,
  SHELL_ROUTE_PATHS.player,
  COSMETICS_PATH,
  REFERRALS_PATH,
];

export const isPlaceAddress = (pathname: string): boolean =>
  PLACE_ADDRESSES.some((address) => matchPath(address, pathname) !== null);
