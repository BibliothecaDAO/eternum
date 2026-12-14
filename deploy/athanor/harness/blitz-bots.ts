import { TroopType } from "@bibliothecadao/types";
import { hash, num, shortString } from "starknet";
import { blitzMap } from "../../../config/source/blitz/map";

export interface BlitzBot {
  name: string;
  troop: TroopType;
  boldness: number;
}

const TEMPERS: readonly Omit<BlitzBot, "name">[] = [
  { troop: TroopType.Knight, boldness: 0.3 },
  { troop: TroopType.Archer, boldness: 0.8 },
  { troop: TroopType.Paladin, boldness: 0.5 },
  { troop: TroopType.Knight, boldness: 0.7 },
  { troop: TroopType.Archer, boldness: 0.4 },
];

export const BLITZ_BOTS: readonly BlitzBot[] = blitzMap.realms.slice(1).map((_, index) => ({
  name: `Bot ${index + 1}`,
  ...TEMPERS[index % TEMPERS.length]!,
}));

export const blitzBotCredentials = (name: string, operatorToken: string) => ({
  label: shortString.encodeShortString(name),
  privateKey: num.toHex(hash.starknetKeccak(`${operatorToken}:${name}`)),
});

const BOTS_AFTER_ONE_PLAYER = 2;

export interface Campaigns {
  mayTarget(bot: string, player: bigint): boolean;
  record(bot: string, players: Iterable<bigint>): void;
}

export const createCampaigns = (): Campaigns => {
  const playersByBot = new Map<string, Set<bigint>>();
  return {
    mayTarget: (bot, player) =>
      [...playersByBot].filter(([other, players]) => other !== bot && players.has(player)).length <
      BOTS_AFTER_ONE_PLAYER,
    record: (bot, players) => void playersByBot.set(bot, new Set(players)),
  };
};
