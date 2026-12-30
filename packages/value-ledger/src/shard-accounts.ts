import { botRealmsId, playerAccountOn, type AccountChain } from "../../identity/src/account";
import { shortString } from "starknet";

export const LAUNCHER_LABEL = shortString.encodeShortString("ETERNUM_LAUNCHER");
export const RELAY_LABEL = shortString.encodeShortString("ETERNUM_VALUE_RELAY");

export const launcherAccountAddress = (shard: AccountChain) => playerAccountOn(shard, botRealmsId(LAUNCHER_LABEL));
export const relayAccountAddress = (shard: AccountChain) => playerAccountOn(shard, botRealmsId(RELAY_LABEL));
