import { CairoOption, CairoOptionVariant } from "starknet";
import { nativePresets } from "../../../config/source/native";
import { gameClockScale, scaleGameClocks } from "../../../config/source/common/season-clock";
import { gameRegistryEvent, manifest, rowEvent, schema } from "../../../contracts/l3/world-native/codec/fixtures";
import { RELEASE_DEFINITIONS } from "../../../contracts/l3/world-native/codec/release-definition";
import { releaseLine } from "../../../packages/core/src/test-support/releases";

export const CHAIN_ID = "0x4c4142";
const FIRST_LAUNCH_AT = 1_800_000;
const SEASON_SECONDS = 864_000;

type Definition = Parameters<typeof scaleGameClocks>[0];

interface Launch {
  gameId: number;
  release: number;
  scale: number;
}

function presetClockScales(): number[] {
  return [...new Set(Object.values(nativePresets).map(gameClockScale))].sort((left, right) => left - right);
}

function scalesThatDivide(definition: Definition, scales: number[]): number[] {
  return scales.filter((scale) => {
    try {
      scaleGameClocks(definition, scale);
      return true;
    } catch {
      return false;
    }
  });
}

function launches(): Launch[] {
  const scales = presetClockScales();
  const found: Launch[] = [];
  for (const [release, definition] of RELEASE_DEFINITIONS)
    for (const scale of scalesThatDivide(definition as unknown as Definition, scales))
      found.push({ gameId: found.length + 1, release, scale });
  return found;
}

function launchEvents({ gameId, release, scale }: Launch, at: number) {
  const definition = RELEASE_DEFINITIONS.get(release)! as { rules: { biome_climate_config: unknown } };
  return [
    gameRegistryEvent({
      game_id: gameId,
      name: "0x72756c6573",
      start_settling_at: String(at),
      start_main_at: String(at),
      scheduled_end_at: String(at + SEASON_SECONDS),
      end_at: String(at + SEASON_SECONDS),
      clock_scale: scale,
    }),
    rowEvent("GameOverrides", [String(gameId)], {
      registration_start: at,
      biome_climate: definition.rules.biome_climate_config,
      map: new CairoOption(CairoOptionVariant.None),
      map_center_offset: 0,
    }),
    rowEvent("GameRelease", [String(gameId)], { release_id: release, created_release_id: release }),
  ];
}

export function chainBlock(number: number, timestamp: number, events: ReturnType<typeof rowEvent>[]) {
  const hash = (value: number) => `0x${(0xb10c00 + value).toString(16)}`;
  const transaction = `0x${(0x7700 + number).toString(16)}`;
  return {
    header: {
      block_number: number,
      block_hash: hash(number),
      parent_hash: hash(number - 1),
      timestamp,
      status: "ACCEPTED_ON_L2",
      transactions: events.length > 0 ? [transaction] : [],
    },
    events: events.map((event, index) => ({
      ...event,
      block_number: number,
      transaction_hash: transaction,
      transaction_index: 0,
      event_index: index,
    })),
    transactions: events.length > 0 ? [{ transaction_hash: transaction, type: "INVOKE", calldata: [] }] : [],
  };
}

export function chainDocument() {
  const releases = [...RELEASE_DEFINITIONS.keys()];
  return {
    ...manifest,
    native: { ...manifest.native, releases: releaseLine(schema.identity, releases), releaseId: Math.max(...releases) },
    shard: {
      chainId: CHAIN_ID,
      accountClassHash: "0x456",
      contracts: {},
      guardianPublicKey: "0xabc",
      l2GasBound: "0x47868c00",
      vrfPublicKey: { x: "0x1", y: "0x2" },
    },
  };
}

export const CHAIN_WORLD = `0x${BigInt(manifest.world.address).toString(16)}`;

export function releaseRulesChain() {
  const games = launches();
  const first = manifest.native.deploymentBlock + 1;
  const blocks = new Map<number, ReturnType<typeof chainBlock>>();
  for (let number = 0; number < first; number++) blocks.set(number, chainBlock(number, FIRST_LAUNCH_AT + number, []));
  for (const [index, game] of games.entries()) {
    const number = first + index;
    blocks.set(number, chainBlock(number, FIRST_LAUNCH_AT + number, launchEvents(game, FIRST_LAUNCH_AT + number)));
  }
  return {
    chainId: CHAIN_ID,
    world: CHAIN_WORLD,
    document: chainDocument(),
    blocks,
    last: first + games.length - 1,
    games,
  };
}
