import { readPrivateJson, writePrivateJsonOnce } from "../scripts/private-file";
import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { ec } from "starknet";
const CURRENT_KEY = "vrf-key.json";
const NEXT_KEY = "vrf-key.next.json";
const ORDER = ec.starkCurve.CURVE.n;
export interface VrfPoint {
  x: string;
  y: string;
}
function point(privateKey: string): VrfPoint {
  if (!/^0x[0-9a-f]{64}$/.test(privateKey) || BigInt(privateKey) === 0n || BigInt(privateKey) >= ORDER)
    throw new Error("Invalid protected VRF credential");
  const bytes = ec.starkCurve.getPublicKey(privateKey, false);
  return {
    x: "0x" + Buffer.from(bytes.subarray(1, 33)).toString("hex"),
    y: "0x" + Buffer.from(bytes.subarray(33)).toString("hex"),
  };
}
export const createShardVrfKey = (directory: string): VrfPoint => createVrfKey(join(directory, CURRENT_KEY));

function createVrfKey(path: string): VrfPoint {
  const bytes = ec.starkCurve.utils.randomPrivateKey();
  const privateKey = "0x" + Buffer.from(bytes).toString("hex").padStart(64, "0");
  bytes.fill(0);
  writePrivateJsonOnce(path, { privateKey });
  return point(privateKey);
}

export const readShardVrfPoint = (directory: string): VrfPoint => readVrfPoint(join(directory, CURRENT_KEY));

const readVrfPoint = (path: string) => point(readPrivateJson<{ privateKey: string }>(path).privateKey);

export function prepareNextVrfKey(directory: string): VrfPoint {
  const next = join(directory, NEXT_KEY);
  return existsSync(next) ? readVrfPoint(next) : createVrfKey(next);
}

export function adoptNextVrfKey(directory: string, inUse: VrfPoint): void {
  const next = join(directory, NEXT_KEY);
  if (existsSync(next) && BigInt(readVrfPoint(next).x) === BigInt(inUse.x))
    renameSync(next, join(directory, CURRENT_KEY));
}
