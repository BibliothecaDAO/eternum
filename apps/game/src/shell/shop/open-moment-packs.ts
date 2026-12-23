import {
  BOON_PACK_MODELS,
  isFirstPurchaseGiftReceived,
  isPackForSale,
  isShopPackId,
  NativeFactStore,
  type NativeModelName,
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
const OWN_MODELS = [
  "Structure",
  "HomeAspect",
  "VeilBoss",
  "PackClaimed",
  "BoonPackClaimed",
  "AccountPackClaimed",
] as const satisfies readonly NativeModelName[];
export const MOMENT_MODELS: readonly NativeModelName[] = [...OWN_MODELS, ...BOON_PACK_MODELS];
const GAME_MODELS = BOON_PACK_MODELS.filter((model) => model !== "HomeAspect");
const QUERY_KEY = ["shell", "moment-packs"];
const REREAD_MS = 60_000;

export const useMomentOffers = (game: ShopGameRef | null) => {
  const player = useRealmsPlayer().data;
  return useQuery({
    queryKey: [...QUERY_KEY, game?.chainId, game?.gameId, player],
    queryFn: game && player ? () => readMomentOffers(game, player, Math.floor(Date.now() / 1000)) : skipToken,
    refetchInterval: REREAD_MS,
  });
};

export const rereadMomentPacks = (queries: QueryClient) => queries.invalidateQueries({ queryKey: QUERY_KEY });

const readMomentOffers = async ({ chainId, gameId }: ShopGameRef, player: string, now: number) => {
  const { url } = await requireOpenShard(chainId);
  const store = storeOf(
    await Promise.all([
      readGameRows(url, { id: gameId, models: OWN_MODELS, owner: player }),
      readGameRows(url, { id: gameId, models: GAME_MODELS }),
    ]),
    { gameId, player, now },
  );
  return momentOffersIn(store, gameId, BigInt(player), now);
};

export interface MomentOffers {
  readonly open: readonly MomentPack[];
  readonly closed: readonly MomentPack[];
  readonly owesGift: boolean;
}

export const momentOffersIn = (store: NativeFactStore, gameId: number, account: bigint, now: number): MomentOffers => {
  const standing = {
    ...realmStandingIn(store, gameId, account, now),
    veilBossBeaten: [...store.inGame("VeilBoss", gameId)].some((boss) => boss.beaten && ownsHome(boss.structure_id)),
    sellsSeasonItems: false,
  };
  const claimed = packClaimsIn(store, gameId, account);
  const packsIn = (state: "open" | "closed") =>
    MOMENT_PACKS.filter((packId) => shopOfferState(packId, standing, claimed).state === state);
  return { open: packsIn("open"), closed: packsIn("closed"), owesGift: !isFirstPurchaseGiftReceived(store, account) };

  function ownsHome(home: number): boolean {
    return store.get("Structure", { game_id: gameId, entity_id: home })?.owner === account;
  }
};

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
