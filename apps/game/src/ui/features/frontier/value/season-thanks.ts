import { useGame } from "@/hooks/context/game-context";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { getActiveGame } from "@/runtime/world/store";
import { useDirectory } from "@/shell/herald";
import { seasonTitle } from "@/shell/season";
import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore, ShopPackId } from "@bibliothecadao/eternum/game-client";
import { seasonThanksCreditId, type SeasonThanksCredit } from "@realms-world/identity";
import { hash } from "starknet";

const CREDIT_MODELS = ["FragmentCredit", "PackCredit"] as const;
const SEEN_KEY = "realms.seen-season-thanks";

export type SeasonThanks = {
  fragments: number;
  packId: ShopPackId;
  season: { name: string; players: number } | null;
};

const creditKey = (credit: SeasonThanksCredit, realmsId: string): bigint =>
  BigInt(hash.starknetKeccak(seasonThanksCreditId(credit, realmsId)));

const readSeasonThanksCredits = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  account: bigint,
  realmsId: string,
): { fragments: number; packId: ShopPackId } | null => {
  const fragments = store.get("FragmentCredit", { game_id: gameId, id: creditKey("fragments", realmsId) });
  const pack = store.get("PackCredit", { game_id: gameId, id: creditKey("pack", realmsId) });
  if (!fragments || !pack || BigInt(fragments.account) !== account || BigInt(pack.account) !== account) return null;
  return { fragments: Number(fragments.amount), packId: pack.pack_id };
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
  const credits = readSeasonThanksCredits(
    setup.store,
    configManager.getActiveGameId(),
    BigInt(player),
    identity.session.user.realmsId,
  );
  return credits && { ...credits, season: season ? { name: seasonTitle(season), players: season.player_count } : null };
};

export const hasSeenSeasonThanks = (): boolean => {
  try {
    return localStorage.getItem(SEEN_KEY) !== null;
  } catch {
    return false;
  }
};

export const markSeasonThanksSeen = (): void => {
  try {
    localStorage.setItem(SEEN_KEY, "seen");
  } catch {
    return;
  }
};
