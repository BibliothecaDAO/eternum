import {
  BOON_PACK_MODELS,
  boonPackClaim,
  isPackForSale,
  isShopPackId,
  NativeFactStore,
  type PackClaim,
  type PackForSale,
  readBoonPackDay,
  SEASON_CLAIMED_PACKS,
  SHOP_PACKS,
  shopOfferState,
  type ShopPackId,
  type ShopStanding,
} from "@bibliothecadao/eternum/game-client";
import { type HeraldGameSnapshot, readGameRows } from "@bibliothecadao/eternum/game-sync";
import { StructureType } from "@bibliothecadao/types";
import { type QueryClient, skipToken, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";

import { useRealmsPlayer } from "../herald";
import type { ShopGameRef } from "./fragment-payment";

type MomentPack = Exclude<PackForSale, ShopPackId>;

const MOMENT_PACKS = Object.keys(SHOP_PACKS)
  .filter(isPackForSale)
  .filter((packId): packId is MomentPack => !isShopPackId(packId));
const OWN_MODELS = ["Structure", "HomeAspect", "VeilBoss", "PackClaimed", "BoonPackClaimed"];
const GAME_MODELS = BOON_PACK_MODELS.filter((model) => !OWN_MODELS.includes(model));
const QUERY_KEY = ["shell", "moment-packs"];
const REREAD_MS = 60_000;

export const useOpenMomentPacks = (game: ShopGameRef | null) => {
  const player = useRealmsPlayer().data;
  return useQuery({
    queryKey: [...QUERY_KEY, game?.chainId, game?.gameId, player],
    queryFn: game && player ? () => readOpenMomentPacks(game, player, Math.floor(Date.now() / 1000)) : skipToken,
    refetchInterval: REREAD_MS,
  });
};

export const rereadMomentPacks = (queries: QueryClient) => queries.invalidateQueries({ queryKey: QUERY_KEY });

const readOpenMomentPacks = async ({ chainId, gameId }: ShopGameRef, player: string, now: number) => {
  const { url } = await requireOpenShard(chainId);
  const store = storeOf(
    await Promise.all([
      readGameRows(url, { id: gameId, models: OWN_MODELS, owner: player }),
      readGameRows(url, { id: gameId, models: GAME_MODELS }),
    ]),
    { gameId, player, now },
  );
  const standing = standingIn(store, gameId, now);
  const claimed = claimsIn(store, gameId, BigInt(player));
  return MOMENT_PACKS.filter((packId) => shopOfferState(packId, standing, claimed).state === "open");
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

const standingIn = (store: NativeFactStore, gameId: number, now: number): ShopStanding => {
  const realms = [...store.inGame("Structure", gameId)].filter(({ base }) => base.category === StructureType.Realm);
  const homes = realms.map(({ entity_id }) => entity_id);
  return {
    castleLevel: realms.length > 0 ? Math.max(...realms.map(({ base }) => base.level)) : null,
    veilBossBeaten: [...store.inGame("VeilBoss", gameId)].some((boss) => boss.beaten),
    boonDay: homes.map((home) => readBoonPackDay(store, gameId, home, now)).find((day) => day !== null) ?? null,
    blitzSeason: null,
  };
};

const claimsIn = (store: NativeFactStore, gameId: number, account: bigint): ReadonlySet<PackClaim> => {
  const ofSeason = SEASON_CLAIMED_PACKS.filter(
    (packId) => store.get("PackClaimed", { game_id: gameId, account, pack_id: packId })?.claimed === true,
  );
  const ofBoons = [...store.inGame("BoonPackClaimed", gameId)].flatMap(({ pack_id, day, claimed }) =>
    claimed && pack_id === "Boon" ? [boonPackClaim(pack_id, Number(day))] : [],
  );
  return new Set([...ofSeason, ...ofBoons]);
};
