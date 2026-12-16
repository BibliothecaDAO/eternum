const SEASON_NAME = /^frontier-\d+$/;

export const seasonGameName = (startsAtSeconds: number): string => `frontier-${startsAtSeconds}`;

export const isSeasonGame = (name: string): boolean => SEASON_NAME.test(name);

export const CHECK_GAME_PREFIX = "check-";

export const isCheckGameName = (name: string): boolean => name.startsWith(CHECK_GAME_PREFIX);

export const blitzGameName = (startsAtSeconds: number, match: number): string => `blitz-${startsAtSeconds}-${match}`;

export const testnetGameName = (startsAtSeconds: number): string => `testnet-${startsAtSeconds}`;
