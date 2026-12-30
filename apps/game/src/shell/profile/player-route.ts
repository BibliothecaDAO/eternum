import type { GameRef } from "@bibliothecadao/eternum/shard";
import { generatePath, useNavigate } from "react-router-dom";

import { usePlayerNames } from "@/hooks/use-player-profile";

import { gameKeyOf, gameOfResults } from "../season-tab/results-link";
import { SHELL_ROUTE_PATHS } from "../shell-routes";

const KEY_BASE = 36;
const PLAYER_KEY = /^(?!0x)[0-9a-z]{1,49}$/;
const SEASON_KEY = "season";
const FELT_BOUND = 2n ** 252n;

const playerKeyOf = (realmsId: string): string => BigInt(realmsId).toString(KEY_BASE);

export const realmsIdOfPlayerKey = (key: string): string | null => {
  if (!PLAYER_KEY.test(key)) return null;
  const id = [...key].reduce((total, digit) => total * BigInt(KEY_BASE) + BigInt(parseInt(digit, KEY_BASE)), 0n);
  return id > 0n && id < FELT_BOUND ? `0x${id.toString(16)}` : null;
};

export const seasonOfPlayerPage = (search: string): GameRef | null =>
  gameOfResults(new URLSearchParams(search).get(SEASON_KEY) ?? undefined);

export const usePlayerLink = (season: GameRef | null): ((account: string) => (() => void) | undefined) => {
  const navigate = useNavigate();
  const names = usePlayerNames();
  return (account) => {
    const realmsId = names.profile(account).realmsId;
    if (realmsId === undefined) return undefined;
    const path = generatePath(SHELL_ROUTE_PATHS.player, { player: playerKeyOf(realmsId) });
    const search = season ? `?${new URLSearchParams({ [SEASON_KEY]: gameKeyOf(season) })}` : "";
    return () => navigate(`${path}${search}`);
  };
};
