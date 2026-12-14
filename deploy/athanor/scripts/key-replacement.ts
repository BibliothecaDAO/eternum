import { readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite } from "../../../config/deployer/clean/world/native/write";
import { adoptNextVrfKey, prepareNextVrfKey, readShardVrfPoint, type VrfPoint } from "../vrf/key-file";

export type KeyRole = "guardian" | "randomness";

export interface GamesKeys {
  guardian(): Promise<string>;
  randomness(): Promise<VrfPoint>;
  replace(entrypoint: string, calldata: string[]): Promise<string>;
}

export interface KeyReplacement {
  directory: string;
  games: GamesKeys;
  publishedGuardian: string;
  report: (event: object) => void;
}

export async function replaceKey(role: KeyRole, leaked: string | undefined, replacement: KeyReplacement) {
  if (leaked && same(await keyInUse(role, replacement.games), leaked)) await sendNextKey(role, leaked, replacement);
  if (leaked) await recordKeyInUse(role, replacement);
  replacement.report({
    event: leaked ? "key_recorded" : "key_in_use",
    role,
    publicKey: await keyInUse(role, replacement.games),
    publishedGuardian: replacement.publishedGuardian,
  });
}

const keyInUse = async (role: KeyRole, games: GamesKeys) =>
  role === "guardian" ? games.guardian() : (await games.randomness()).x;

async function sendNextKey(
  role: KeyRole,
  leaked: string,
  { directory, games, publishedGuardian, report }: KeyReplacement,
) {
  if (role === "guardian" && same(publishedGuardian, leaked))
    throw new Error("The guardian still signs with the leaked key: replace its secret first");
  const transaction =
    role === "guardian"
      ? await games.replace("set_guardian", [publishedGuardian])
      : await games.replace("set_randomness", randomnessCall(directory, prepareNextVrfKey(directory)));
  report({ event: "key_replaced", role, transaction });
}

const randomnessCall = (directory: string, { x, y }: VrfPoint) => [
  x,
  y,
  readJson(directory, "native-world.json").shard.l2GasBound,
];

async function recordKeyInUse(role: KeyRole, { directory, games }: KeyReplacement) {
  if (role === "guardian") {
    const guardianPublicKey = await games.guardian();
    rewrite(directory, "native-world.json", ({ shard }) => ({ shard: { ...shard, guardianPublicKey } }));
    return;
  }
  const inUse = await games.randomness();
  adoptNextVrfKey(directory, inUse);
  const vrfPublicKey = readShardVrfPoint(directory);
  if (!same(vrfPublicKey.x, inUse.x) || !same(vrfPublicKey.y, inUse.y))
    throw new Error("Games names a randomness key this shard does not hold: restore it before retrying");
  rewrite(directory, "host-accounts.json", () => ({ vrfPublicKey }));
  rewrite(directory, "native-world.json", ({ shard }) => ({ shard: { ...shard, vrfPublicKey } }));
}

const readJson = (directory: string, name: string) => JSON.parse(readFileSync(join(directory, name), "utf8"));

function rewrite(directory: string, name: string, change: (recorded: { shard: object }) => object) {
  const recorded = readJson(directory, name);
  atomicWrite(join(directory, name), `${JSON.stringify({ ...recorded, ...change(recorded) }, null, 2)}\n`);
}

const same = (left: string, right: string) => BigInt(left) === BigInt(right);
