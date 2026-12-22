import { mapCenter } from "@bibliothecadao/eternum";
import {
  HISTORY_PAGE_LIMIT,
  readGameRows,
  readHerald,
  type HeraldGameSnapshot,
  type HeraldHistoryEvent,
} from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { lifetimeOf } from "@bibliothecadao/notifications";
import { deepSites } from "@bibliothecadao/types";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { buildPlayHref } from "@/play/navigation/play-route";
import { requireOpenShard } from "@/runtime/world/shards";
import { type DirectoryGame, gameRefOf, useRealmsPlayer } from "@/shell/herald";

const SITE_MODELS = ["DeepSite", "SliceRules"] as const;
const SEEN_KEY = "realms.seen-guard-attack";

export interface GuardAttack {
  kind: "guard-attacked" | "guard-fell";
  siteId: bigint;
  at: number;
  x: number;
  y: number;
}

export interface AttackedSite extends GuardAttack {
  siteName: string;
  col: number;
  row: number;
}

type BattleValue = {
  defender_id: string;
  defender_owner: string;
  defender: { player: string; after: string };
  coord: { x: string; y: string };
  timestamp: string;
};

const attackOf = ({ value }: HeraldHistoryEvent): GuardAttack & { defender: bigint; garrison: bigint } => {
  const battle = value as BattleValue;
  return {
    kind: BigInt(battle.defender.after) === 0n ? "guard-fell" : "guard-attacked",
    siteId: BigInt(battle.defender_id),
    defender: BigInt(battle.defender.player),
    garrison: BigInt(battle.defender_owner),
    at: Number(battle.timestamp) * 1000,
    x: Number(battle.coord.x),
    y: Number(battle.coord.y),
  };
};

export const guardAttacksOn = (battles: readonly HeraldHistoryEvent[], player: string): GuardAttack[] =>
  battles
    .map(attackOf)
    .filter(({ defender, garrison }) => garrison !== 0n && defender === BigInt(player))
    .map(({ kind, siteId, at, x, y }) => ({ kind, siteId, at, x, y }))
    .toSorted((left, right) => right.at - left.at);

export const attackedSiteOf = (
  attacks: readonly GuardAttack[],
  snapshot: Pick<HeraldGameSnapshot, "models">,
): AttackedSite | null => {
  const rowsOf = (model: (typeof SITE_MODELS)[number]) =>
    snapshot.models.find((each) => each.model === model)?.rows.map(({ value }) => value) ?? [];
  const kinds = new Map(rowsOf("DeepSite").map((site) => [BigInt(String(site.entity_id)), Number(site.kind)]));
  const attack = attacks.find(({ siteId }) => kinds.has(siteId));
  if (!attack) return null;
  const site = deepSites.find(({ id }) => id === kinds.get(attack.siteId));
  const rules = rowsOf("SliceRules")[0];
  if (!site || !rules) throw new Error(`Herald names no Deep site ${attack.siteId}`);
  const center = mapCenter(Number(rules.map_center_offset));
  return { ...attack, siteName: site.name, col: attack.x - center, row: attack.y - center };
};

const readAttackedSite = async ({ chainId, gameId }: GameRef, player: string): Promise<AttackedSite | null> => {
  const { url } = await requireOpenShard(chainId);
  const history = { id: gameId, owner: player, model: "BattleEvent", limit: HISTORY_PAGE_LIMIT };
  const attacks = guardAttacksOn((await readHerald(url, "history", history)).items, player);
  if (attacks.length === 0) return null;
  return attackedSiteOf(attacks, await readGameRows(url, { id: gameId, models: SITE_MODELS }));
};

const readSeen = (): number => {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0);
  } catch {
    return 0;
  }
};

const keepSeen = (at: number): void => {
  try {
    localStorage.setItem(SEEN_KEY, String(at));
  } catch {
    return;
  }
};

export const isStanding = ({ at, kind }: GuardAttack, seen: number, now: number): boolean =>
  at > seen && at + lifetimeOf(kind) > now * 1000;

export const useGuardAttack = (game: DirectoryGame | null, now: number) => {
  const player = useRealmsPlayer().data;
  const [seen, setSeen] = useState(readSeen);
  const ref = game?.status === "Live" ? gameRefOf(game) : null;
  const attack = useQuery({
    queryKey: ["launcher", "guard-attack", ref?.chainId, ref?.gameId, player],
    queryFn: ref && player ? () => readAttackedSite(ref, player) : skipToken,
    refetchInterval: 30_000,
  }).data;
  if (!ref || !attack || !isStanding(attack, seen, now)) return null;
  const { kind, siteName, col, row, at } = attack;
  const markSeen = () => {
    keepSeen(at);
    setSeen(at);
  };
  return { kind, siteName, href: buildPlayHref({ ...ref, scene: "map", col, row }), markSeen };
};
