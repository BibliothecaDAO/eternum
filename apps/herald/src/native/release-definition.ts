import { TroopType } from "@bibliothecadao/types";
import { CairoCustomEnum, CairoOption, CairoOptionVariant } from "starknet";
import releaseFile from "../../../../contracts/l3/world-native/schema/release-definition.json";
import releaseArchive from "./release-definitions.json";
import type { DecodedRecord } from "../types";

class NativeReleaseDefinitionUnknown extends Error {
  constructor(release: number) {
    super(`No rule definition for release ${release}`);
    this.name = "NativeReleaseDefinitionUnknown";
  }
}

export type ReleaseDefinitions = ReadonlyMap<number, DecodedRecord>;

export function releaseDefinitionText(release: number, definition: unknown): string {
  return (
    JSON.stringify(
      { release, definition },
      (_key, value) => (typeof value === "bigint" ? value.toString() : value),
      2,
    ) + "\n"
  );
}

export function readReleaseDefinitions(...files: unknown[]): ReleaseDefinitions {
  const definitions = new Map<number, DecodedRecord>();
  for (const file of files) {
    const { release, definition } = file as { release: number; definition: unknown };
    if (!Number.isSafeInteger(release)) throw new Error("A release definition names no release");
    if (definitions.has(release)) throw new Error(`Two rule definitions for release ${release}`);
    definitions.set(release, revive(definition) as DecodedRecord);
  }
  return definitions;
}

type ReleaseFile = { release: number; definition: unknown };

type ArchivedDefinition = { releases: number[]; definition: unknown };

function archivedReleaseFiles(archive: readonly ArchivedDefinition[]): ReleaseFile[] {
  return archive.flatMap(({ releases, definition }) => releases.map((release) => ({ release, definition })));
}

export const RELEASE_DEFINITIONS = readReleaseDefinitions(...archivedReleaseFiles(releaseArchive), releaseFile);

function findArchivedRangedStaminaKey(archive: readonly ArchivedDefinition[]): string | null {
  for (const file of archive) {
    const rules = (file.definition as { rules?: { troop_stamina_config?: Record<string, unknown> } }).rules;
    const stamina = rules?.troop_stamina_config;
    if (!stamina) continue;
    const key = Object.keys(stamina).find(
      (candidate) =>
        candidate.startsWith("stamina_") &&
        candidate.endsWith("_max") &&
        candidate !== "stamina_knight_max" &&
        candidate !== "stamina_paladin_max" &&
        candidate !== "stamina_archer_max",
    );
    if (key) return key;
  }
  return null;
}

const ARCHIVED_RANGED_STAMINA_KEY = findArchivedRangedStaminaKey(releaseArchive);

const ARCHIVED_RANGED_TROOP_CATEGORY = ARCHIVED_RANGED_STAMINA_KEY
  ? `${ARCHIVED_RANGED_STAMINA_KEY.slice("stamina_".length, "stamina_".length + 1).toUpperCase()}${ARCHIVED_RANGED_STAMINA_KEY.slice("stamina_".length + 1, -"_max".length)}`
  : null;

export function normalizeArchivedTroopValues<T>(value: T): T {
  if (!ARCHIVED_RANGED_STAMINA_KEY || !ARCHIVED_RANGED_TROOP_CATEGORY) return value;
  if (Array.isArray(value)) {
    let changed = false;
    const mapped = value.map((item) => {
      const next = normalizeArchivedTroopValues(item);
      if (next !== item) changed = true;
      return next;
    });
    return (changed ? mapped : value) as T;
  }
  if (value === null || typeof value !== "object") return value;
  if (value instanceof CairoOption || value instanceof CairoCustomEnum) return value;
  const record = value as Record<string, unknown>;
  const entries = Object.entries(record);
  if (entries.length === 1 && entries[0]![0] === ARCHIVED_RANGED_TROOP_CATEGORY) {
    return { [TroopType.Archer]: normalizeArchivedTroopValues(entries[0]![1]) } as T;
  }
  let changed = false;
  const result: Record<string, unknown> = {};
  for (const [key, member] of entries) {
    const next =
      key === "category" && member === ARCHIVED_RANGED_TROOP_CATEGORY
        ? TroopType.Archer
        : normalizeArchivedTroopValues(member);
    if (next !== member) changed = true;
    result[key] = next;
  }
  if (ARCHIVED_RANGED_STAMINA_KEY in result && !("stamina_archer_max" in result)) {
    result.stamina_archer_max = result[ARCHIVED_RANGED_STAMINA_KEY];
    changed = true;
  }
  return (changed ? result : value) as T;
}

export function archiveOutgoingRelease(
  archive: readonly ArchivedDefinition[],
  outgoing: ReleaseFile,
  incoming: ReleaseFile,
): readonly ArchivedDefinition[] {
  if (outgoing.release > incoming.release)
    throw new Error(`Release ${incoming.release} cannot follow release ${outgoing.release}`);
  if (gameClock(outgoing) !== gameClock(incoming))
    throw new Error(
      `Release ${incoming.release} changes the game clock of release ${outgoing.release} (tick_config, day_unit_seconds, mode_rules), which a live game cannot follow`,
    );
  if (raceTerms(outgoing) !== raceTerms(incoming))
    throw new Error(
      `Release ${incoming.release} changes the race terms of release ${outgoing.release} (stage_height, altar_threshold), which a live game's heights and altar bars cannot follow`,
    );
  if (outgoing.release === incoming.release || archive.some(({ releases }) => releases.includes(outgoing.release)))
    return archive;
  const definition = JSON.stringify(outgoing.definition);
  const shared = archive.find((archived) => JSON.stringify(archived.definition) === definition);
  if (!shared) return [...archive, { releases: [outgoing.release], definition: outgoing.definition }];
  return archive.map((archived) =>
    archived === shared ? { ...archived, releases: [...archived.releases, outgoing.release] } : archived,
  );
}

function gameClock({ definition }: ReleaseFile): string {
  const { tick_config, day_unit_seconds, mode_rules } = (definition as { rules: Record<string, unknown> }).rules;
  return JSON.stringify({ tick_config, day_unit_seconds, mode_rules });
}

interface RaceTermsDefinition {
  economy?: { race?: { Some?: { stage_height?: number } }; deep?: { Some?: { altar_threshold?: number } } };
}

function raceTerms({ definition }: ReleaseFile): string {
  const { economy } = definition as RaceTermsDefinition;
  return JSON.stringify({
    stage_height: economy?.race?.Some?.stage_height,
    altar_threshold: economy?.deep?.Some?.altar_threshold,
  });
}

export function releaseDefinition(definitions: ReleaseDefinitions, release: number): DecodedRecord {
  const definition = definitions.get(release);
  if (!definition) throw new NativeReleaseDefinitionUnknown(release);
  return definition;
}

function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive);
  if (value === null || typeof value !== "object") return value;
  const entries = Object.entries(value);
  const [only] = entries;
  if (entries.length === 1 && only![0] === "Some") return new CairoOption(CairoOptionVariant.Some, revive(only![1]));
  if (entries.length === 1 && only![0] === "None") return new CairoOption(CairoOptionVariant.None);
  if (entries.length === 1 && only![0] === "variant") return new CairoCustomEnum(revive(only![1]) as never);
  return Object.fromEntries(entries.map(([key, member]) => [key, revive(member)]));
}
