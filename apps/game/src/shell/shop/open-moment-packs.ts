import {
  BOON_PACK_MODELS,
  boonPackClaim,
  isFirstPurchaseGiftReceived,
  isPackForSale,
  isShopPackId,
  NativeFactStore,
  type PackForSale,
  packClaimsIn,
  realmStandingIn,
  SHOP_PACKS,
  shopOfferState,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";
import { type HeraldGameSnapshot, readGameRows } from "@bibliothecadao/eternum/game-sync";
import { type QueryClient, skipToken, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";

import { useRealmsPlayer } from "../herald";
import type { ShopGameRef } from "./fragment-payment";

export type MomentPack = Exclude<PackForSale, ShopPackId>;

const MOMENT_PACKS = Object.keys(SHOP_PACKS)
  .filter(isPackForSale)
  .filter((packId): packId is MomentPack => !isShopPackId(packId));
const OWN_MODELS = ["Structure", "HomeAspect", "VeilBoss", "PackClaimed", "BoonPackClaimed", "AccountPackClaimed"];
const GAME_MODELS = BOON_PACK_MODELS.filter((model) => !OWN_MODELS.includes(model));
const QUERY_KEY = ["shell", "moment-packs"];
const REREAD_MS = 60_000;

export interface MomentOffers {
  readonly open: readonly MomentPack[];
  readonly closed: readonly MomentPack[];
  readonly openings: readonly string[];
  readonly owesGift: boolean;
}

export const NEWCOMER_OFFERS: MomentOffers = { open: [], closed: MOMENT_PACKS, openings: [], owesGift: true };

export const useMomentOffers = (game: ShopGameRef | null) => {
  const reader = useRealmsPlayer();
  const player = reader.data;
  const offers = useQuery({
    queryKey: [...QUERY_KEY, game?.chainId, game?.gameId, player],
    queryFn: game && player ? () => readMomentOffers(game, player, Math.floor(Date.now() / 1000)) : skipToken,
    refetchInterval: REREAD_MS,
  });
  return {
    data: offers.data,
    error: offers.error,
    isFirstRead: [reader, offers].some(({ isLoading, failureCount }) => isLoading && failureCount === 0),
  };
};

export const rereadMomentPacks = (queries: QueryClient) => queries.invalidateQueries({ queryKey: QUERY_KEY });

const readMomentOffers = async (
  { chainId, gameId }: ShopGameRef,
  player: string,
  now: number,
): Promise<MomentOffers> => {
  const { url } = await requireOpenShard(chainId);
  const store = storeOf(
    await Promise.all([
      readGameRows(url, { id: gameId, models: OWN_MODELS, owner: player }),
      readGameRows(url, { id: gameId, models: GAME_MODELS }),
    ]),
    { gameId, player, now },
  );
  const account = BigInt(player);
  const standing = {
    ...realmStandingIn(store, gameId, account, now),
    veilBossBeaten: [...store.inGame("VeilBoss", gameId)].some((boss) => boss.beaten),
    sellsSeasonItems: false,
  };
  const claimed = packClaimsIn(store, gameId, account);
  const packsIn = (state: "open" | "closed") =>
    MOMENT_PACKS.filter((packId) => shopOfferState(packId, standing, claimed).state === state);
  const open = packsIn("open");
  return {
    open,
    closed: packsIn("closed"),
    openings: open.map((packId) => [chainId, gameId, openingOf(packId, standing.boonDay)].join(":")),
    owesGift: !isFirstPurchaseGiftReceived(store, account),
  };
};

const openingOf = (packId: MomentPack, boonDay: number | null): string =>
  packId === "Boon" && boonDay !== null ? boonPackClaim(packId, boonDay) : packId;

const storeOf = (
  snapshots: readonly HeraldGameSnapshot[],
  { gameId, player, now }: { gameId: number; player: string; now: number },
): NativeFactStore => {
  const store = new NativeFactStore();
  store.applyFacts(
    snapshots
      .flatMap(({ models }) => models)
      .flatMap(({ model, rows }) => rows.map(({ key, value }) => ({ model, key, value }))),
  );
  store.setSnapshot({ gameId, actor: player, complete: true, timestamp: now });
  return store;
};
