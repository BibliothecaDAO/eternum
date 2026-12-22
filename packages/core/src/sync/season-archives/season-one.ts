import type { AspectId } from "@bibliothecadao/types";
import type { SiteKind } from "../../utils/expeditions";
import type { HeraldGameDirectoryEntry, HeraldGameStats } from "../herald-http-types";

export const SEASON_ONE_SITES = [
  "Camp",
  "Rift",
  "Ruin",
  "Beasts",
  "VeilBoss",
  "DeepShadow",
] as const satisfies readonly SiteKind[];

export interface SeasonOneRealm {
  realmId: number;
  aspect: AspectId;
  glory: bigint;
  contribution: bigint;
  level: number;
  deepest: number;
  seal: boolean;
  lords: number;
  quests: number;
  battles: number;
  tiles: number;
  sites: Record<SiteKind, number>;
}

export type SeasonOneRow = [
  realmId: number,
  aspect: number,
  glory: string,
  contribution: string,
  level: number,
  deepest: number,
  seal: number,
  lords: number,
  quests: number,
  battles: number,
  tiles: number,
  ...sites: number[],
];

export interface SeasonOneArchive {
  version: 1;
  chain_id: string;
  confirmed_block: number;
  read_at: string;
  game: HeraldGameDirectoryEntry;
  totals: Pick<HeraldGameStats, "tiles_explored" | "battles"> & { transactions: number };
  realms: SeasonOneRow[];
}

export const seasonOneRowOf = (realm: SeasonOneRealm): SeasonOneRow => [
  realm.realmId,
  realm.aspect,
  realm.glory.toString(),
  realm.contribution.toString(),
  realm.level,
  realm.deepest,
  Number(realm.seal),
  realm.lords,
  realm.quests,
  realm.battles,
  realm.tiles,
  ...SEASON_ONE_SITES.map((kind) => realm.sites[kind]),
];

export const seasonOneRealmOf = ([
  realmId,
  aspect,
  glory,
  contribution,
  level,
  deepest,
  seal,
  lords,
  quests,
  battles,
  tiles,
  ...sites
]: SeasonOneRow): SeasonOneRealm => ({
  realmId,
  aspect: aspect as AspectId,
  glory: BigInt(glory),
  contribution: BigInt(contribution),
  level,
  deepest,
  seal: seal === 1,
  lords,
  quests,
  battles,
  tiles,
  sites: Object.fromEntries(SEASON_ONE_SITES.map((kind, index) => [kind, sites[index]!])) as Record<SiteKind, number>,
});
