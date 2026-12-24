import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readRecording } from "./fake-madara";
import { data } from "./processes";

export const manifestPath = join(data, "native-world.json");
export const CHECKPOINT_BLOCK = 722_442;
export const PRECONFIRMED_RECORDING = "preconfirmed.jsonl";

export interface OverlaySet {
  checkpoint: string;
  block: number;
  blocks: string[];
}

function recordingSets(files: string[]) {
  const checkpoint = files.find((file) => /^fold-\d+\.json\.gz$/.test(file));
  if (!checkpoint || !files.includes(PRECONFIRMED_RECORDING))
    throw new Error(`data.sha256 pins no fold-<block>.json.gz beside ${PRECONFIRMED_RECORDING}`);
  const block = Number(checkpoint.match(/\d+/)![0]);
  const blockFiles = files.filter((file) => /^txs-\d+.*\.jsonl$/.test(file));
  const firstBlock = (file: string) => Number(file.match(/^txs-(\d+)/)![1]);
  const overlay: OverlaySet = { checkpoint, block, blocks: blockFiles.filter((file) => firstBlock(file) >= block) };
  return { replay: blockFiles.filter((file) => firstBlock(file) < block), overlay };
}

export function readRecordings() {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const pinned = readFileSync(join(import.meta.dir, "data.sha256"), "utf8")
    .trim()
    .split("\n");
  const sets = recordingSets(pinned.map((line) => line.split(/\s+/)[1]!));
  return {
    chain: manifest.shard.chainId as string,
    world: `0x${BigInt(manifest.world.address).toString(16)}`,
    blocks: readRecording(sets.replay.map((file) => join(data, file))),
    overlay: sets.overlay,
  };
}
