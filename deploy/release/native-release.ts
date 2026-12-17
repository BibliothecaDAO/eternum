import { nativeIdentifiers } from "../../contracts/l3/world-native/schema/client.gen";

export const REGISTERED = "Last registered release";
export const SCHEMAS_RUN = "Schemas run";

export function lastRegisteredRelease(records: readonly { [REGISTERED]?: number }[]): number | undefined {
  const registered = records.flatMap((record) => record[REGISTERED] ?? []);
  return registered.length > 0 ? Math.max(...registered) : undefined;
}

export const NATIVE_RELEASES = {
  frontier: {
    family: nativeIdentifiers.family.FRONTIER,
    release: 50,
    since: 50,
    artifacts: "target/dev",
    liveGamesFollow: true,
  },
  blitz: {
    family: nativeIdentifiers.family.BLITZ,
    release: 51,
    since: 51,
    artifacts: "target/blitz/dev",
    liveGamesFollow: false,
  },
} as const;

export const VERIFIER_ARTIFACT = "contracts/l3/vrf-verifier/target/dev/realms_vrf_verifier_Verifier";
export const PLAYER_ACCOUNT_ARTIFACT = "contracts/l3/player-account/target/dev/realms_player_account_RealmsAccount";

export type ReleaseName = keyof typeof NATIVE_RELEASES;
export const RELEASE_NAMES = Object.keys(NATIVE_RELEASES) as ReleaseName[];

export function releaseNameOf(family: number): ReleaseName {
  const name = RELEASE_NAMES.find((candidate) => NATIVE_RELEASES[candidate].family === family);
  if (!name) throw new Error(`No release line for family ${family}`);
  return name;
}
