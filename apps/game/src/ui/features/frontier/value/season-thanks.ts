import { useGame } from "@/hooks/context/game-context";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { getActiveGame } from "@/runtime/world/store";
import { useDirectory } from "@/shell/herald";
import { seasonTitle } from "@/shell/season";
import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore, ShopPackId } from "@bibliothecadao/eternum/game-client";
import { SEASON_THANKS, seasonThanksCreditId, type SeasonThanksCredit } from "@realms-world/identity";
import { hash } from "starknet";

const CREDIT_MODELS = ["FragmentCredit", "PackCredit"] as const;
const SEEN_KEY = "realms.seen-season-thanks";

export type SeasonThanks = {
  realmsId: string;
  fragments: number;
  packId: ShopPackId;
  season: { name: string; players: number } | null;
};

const creditKey = (credit: SeasonThanksCredit, realmsId: string): bigint =>
  BigInt(hash.starknetKeccak(seasonThanksCreditId(credit, realmsId)));

const isThanked = (store: Pick<NativeFactStore, "get">, gameId: number, account: bigint, realmsId: string): boolean => {
  const fragments = store.get("FragmentCredit", { game_id: gameId, id: creditKey("fragments", realmsId) });
  const pack = store.get("PackCredit", { game_id: gameId, id: creditKey("pack", realmsId) });
  return (
    fragments !== undefined &&
    pack !== undefined &&
    BigInt(fragments.account) === account &&
    BigInt(pack.account) === account
  );
};

const useThisSeason = () => {
  const active = getActiveGame();
  const games = useDirectory().data?.games ?? [];
  return active
    ? games.find((game) => BigInt(game.chainId) === BigInt(active.chainId) && game.game_id === active.gameId)
    : undefined;
};

export const useSeasonThanks = (player: string | null): SeasonThanks | null => {
  const { setup } = useGame();
  const identity = useIdentitySession();
  const season = useThisSeason();
  useNativeRevision(CREDIT_MODELS);
  if (identity.status !== "signed-in" || player === null) return null;
  const { realmsId } = identity.session.user;
  if (!isThanked(setup.store, configManager.getActiveGameId(), BigInt(player), realmsId)) return null;
  return {
    realmsId,
    fragments: SEASON_THANKS.fragments,
    packId: SEASON_THANKS.packId,
    season: season ? { name: seasonTitle(season), players: season.player_count } : null,
  };
};

const seenKey = (realmsId: string) => `${SEEN_KEY}.${realmsId.toLowerCase()}`;

export const hasSeenSeasonThanks = (realmsId: string): boolean => {
  try {
    return localStorage.getItem(seenKey(realmsId)) !== null;
  } catch {
    return false;
  }
};

export const markSeasonThanksSeen = (realmsId: string): void => {
  try {
    localStorage.setItem(seenKey(realmsId), "seen");
  } catch {
    return;
  }
};
