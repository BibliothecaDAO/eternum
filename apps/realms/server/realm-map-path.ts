import { environmentL2, type ValueEnvironment } from "@realms-world/chain";

export interface MapSource {
  ENVIRONMENT: ValueEnvironment;
  MARKETPLACE_API_URL: string;
}

export const REALM_MAPS = "/api/realm-maps/";
export const MAP_FILE = /^[0-9a-f]{64}\.svg$/;
export const mapDirectory = (env: MapSource) =>
  new URL(`${env.MARKETPLACE_API_URL}/v1/chains/${environmentL2(env.ENVIRONMENT).chain}/assets/`);

export const realmMapPath = (env: MapSource, image?: string | null): string | null => {
  if (!image) return null;
  const directory = mapDirectory(env);
  const name = image.split("/").at(-1)!;
  if (!MAP_FILE.test(name)) return null;
  const source = new URL(name, directory);
  return image === source.pathname || image === source.href ? REALM_MAPS + name : null;
};
