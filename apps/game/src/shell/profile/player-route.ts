import { generatePath, useLocation, useNavigate } from "react-router-dom";

import { usePlayerNames } from "@/hooks/use-player-profile";

import { openedFrom } from "../frame/opened-from";
import { SHELL_ROUTE_PATHS } from "../shell-routes";

const KEY_BASE = 36;
const PLAYER_KEY = /^(?!0x)[0-9a-z]{1,49}$/;
const FELT_BOUND = 2n ** 252n;

const playerKeyOf = (realmsId: string): string => BigInt(realmsId).toString(KEY_BASE);

export const realmsIdOfPlayerKey = (key: string): string | null => {
  if (!PLAYER_KEY.test(key)) return null;
  const id = [...key].reduce((total, digit) => total * BigInt(KEY_BASE) + BigInt(parseInt(digit, KEY_BASE)), 0n);
  return id > 0n && id < FELT_BOUND ? `0x${id.toString(16)}` : null;
};

export const usePlayerLink = (): ((account: string) => (() => void) | undefined) => {
  const navigate = useNavigate();
  const here = useLocation();
  const names = usePlayerNames();
  return (account) => {
    const realmsId = names.profile(account).realmsId;
    if (realmsId === undefined) return undefined;
    const path = generatePath(SHELL_ROUTE_PATHS.player, { player: playerKeyOf(realmsId) });
    return () => navigate(path, { state: openedFrom(here) });
  };
};
