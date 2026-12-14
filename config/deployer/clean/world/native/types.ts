import type { NativeRelease, NativeSchema } from "../../../../../contracts/l3/world-native/codec/schema";
import type { ClassArtifact } from "../../shared/declare";
import type { Abi } from "starknet";
import type { NativeReleases } from "@bibliothecadao/eternum/game-sync";

export interface ShardRecord {
  chainId: string;
  accountClassHash: string;
  contracts: Record<string, string>;
  guardianPublicKey: string;
  l2GasBound: string;
  vrfPublicKey: { x: string; y: string };
}

export interface NativeWorldManifest {
  native: NativeRelease;
  world: { address: string; class_hash: string; seed: string; name: string; entrypoints: string[]; abi: Abi };
  contracts: Array<{ address: string; class_hash: string; init_calldata: string[]; selector: string }>;
  shard: ShardRecord;
}
/**
 * What the registrar, administrative commands and result recording read of a shard's world: its chain, Games
 * address and the schema it runs. A deployment document carries it all; so does a shard's public manifest together
 * with the schema this release was built with.
 */
export interface RegistrarWorld {
  native: Pick<NativeRelease, "activeSchema" | "schemas">;
  world: { address: string };
  shard: Pick<ShardRecord, "chainId" | "l2GasBound">;
}

export interface NativeAuthentication {
  account_class: string;
  guardian_public_key: string;
}
export interface ServiceAccount {
  role: "set_launcher" | "set_ledger_operator";
  label: string;
  deviceKey: string;
}
export interface NativeLogic extends ClassArtifact {
  name: string;
}
export interface NativeGames extends ClassArtifact {
  address: string;
  salt: string;
  constructorCalldata: string[];
}
export interface NativeWorld {
  seed: string;
  authority: string;
  services: ServiceAccount[];
  vrfPublicKey: { x: string; y: string };
  l2GasBound: string;
  verifier: NativeLogic;
  authentication: NativeAuthentication;
  playerAccount: NativeLogic;
  schema: NativeSchema;
  games: NativeGames;
  logic: NativeLogic[];
  migration?: NativeLogic;
  release: NativeReleaseFacts;
  previous?: NativeWorldManifest;
}
export interface NativeReleaseFacts {
  family: number;
  releaseId: number;
  schema: string;
  migrationClassHash: string;
  classes: { games: string; logic: Record<string, string>; account: string; verifier: string };
}
export interface ShippedReleases {
  releases: NativeReleaseFacts[];
}
export interface NativeClassPlan {
  name: string;
  classHash: string;
  declared: boolean;
}
export interface NativePlan {
  worldAddress: string;
  blockNumber: number;
  classes: NativeClassPlan[];
  deployedClassHash: string | null;
  gamesUpgrade: boolean;
  realmCatalogue?: { initialized: number; digest: string };
  releaseRegistered: boolean;
  releases: NativeReleases;
  unsetServices: ServiceAccount[];
  approvesAccountClass: boolean;
  blockers: string[];
  synced: boolean;
}
export interface NativeTransaction {
  action:
    | "declare"
    | "deploy"
    | "upgrade"
    | "initialize_realm_traits"
    | "register_release"
    | "apply_release"
    | "approve_account_class"
    | ServiceAccount["role"];
  domain: string;
  hash: string;
}
