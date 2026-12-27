import { env } from "../../env";

const REPOSITORY = "https://github.com/BibliothecaDAO/eternum";
const COMMIT = /^[0-9a-f]{40}$/i;
const SHORT_COMMIT = 7;

export interface BuildVersion {
  name: string;
  address: string;
}

export const buildVersionOf = (version: string): BuildVersion | null => {
  if (!version) return null;
  return COMMIT.test(version)
    ? { name: version.slice(0, SHORT_COMMIT), address: `${REPOSITORY}/commit/${version}` }
    : { name: version, address: REPOSITORY };
};

export const RUNNING_BUILD = buildVersionOf(env.VITE_PUBLIC_GAME_VERSION);
