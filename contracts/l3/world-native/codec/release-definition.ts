import { CairoCustomEnum, CairoOption, CairoOptionVariant } from "starknet";
import blitzReleaseFile from "../schema/blitz-release-definition.json";
import releaseFile from "../schema/release-definition.json";
import releaseArchive from "../schema/release-definitions.json";
import type { DecodedRecord } from "./json";

type ReleaseDefinitions = ReadonlyMap<number, DecodedRecord>;

export function releaseDefinitionText(release: number, definition: unknown): string {
  return (
    JSON.stringify(
      { release, definition },
      (_key, value) => (typeof value === "bigint" ? value.toString() : value),
      2,
    ) + "\n"
  );
}

function readReleaseDefinitions(...files: unknown[]): ReleaseDefinitions {
  const definitions = new Map<number, DecodedRecord>();
  for (const file of files) {
    const { release, definition } = file as { release: number; definition: unknown };
    if (!Number.isSafeInteger(release)) throw new Error("A release definition names no release");
    if (definitions.has(release)) throw new Error(`Two rule definitions for release ${release}`);
    definitions.set(release, revive(definition) as DecodedRecord);
  }
  return definitions;
}

export type ReleaseFile = { release: number; definition: unknown };

export type ArchivedDefinition = { releases: number[]; definition: unknown };

function archivedReleaseFiles(archive: readonly ArchivedDefinition[]): ReleaseFile[] {
  return archive.flatMap(({ releases, definition }) => releases.map((release) => ({ release, definition })));
}

export const RELEASE_DEFINITIONS = readReleaseDefinitions(
  ...archivedReleaseFiles(releaseArchive),
  releaseFile,
  blitzReleaseFile,
);

export function archiveOutgoingRelease(
  archive: readonly ArchivedDefinition[],
  outgoing: ReleaseFile,
  incoming: ReleaseFile,
): readonly ArchivedDefinition[] {
  if (outgoing.release > incoming.release)
    throw new Error(`Release ${incoming.release} cannot follow release ${outgoing.release}`);
  if (outgoing.release === incoming.release || archive.some(({ releases }) => releases.includes(outgoing.release)))
    return archive;
  const definition = JSON.stringify(outgoing.definition);
  const shared = archive.find((archived) => JSON.stringify(archived.definition) === definition);
  if (!shared) return [...archive, { releases: [outgoing.release], definition: outgoing.definition }];
  return archive.map((archived) =>
    archived === shared ? { ...archived, releases: [...archived.releases, outgoing.release] } : archived,
  );
}

export type ArchiveStep = {
  commit: string;
  archive: readonly ArchivedDefinition[];
  heldBefore: readonly ReleaseFile[];
};

export function rewrittenReleases(steps: readonly ArchiveStep[]): string[] {
  const archived = new Map<number, string>();
  const refusals = new Map<number, string>();
  for (const { commit, archive, heldBefore } of steps)
    for (const { release, definition } of archivedReleaseFiles(archive)) {
      const text = JSON.stringify(definition);
      const first = archived.get(release);
      if (first === undefined) {
        archived.set(release, text);
        const held = heldBefore.find((file) => file.release === release);
        if (held && JSON.stringify(held.definition) !== text)
          refusals.set(release, `${commit} archives release ${release} with numbers the line did not hold under it`);
      } else if (first !== text) refusals.set(release, `${commit} rewrites the archived release ${release}`);
    }
  return [...refusals.values()];
}

export function assertLiveGamesCanFollow(outgoing: ReleaseFile, incoming: ReleaseFile): void {
  if (gameClock(outgoing) !== gameClock(incoming))
    throw new Error(
      `Release ${incoming.release} changes the game clock of release ${outgoing.release} (tick_config, day_unit_seconds, mode_rules), which a live game cannot follow`,
    );
  if (raceTerms(outgoing) !== raceTerms(incoming))
    throw new Error(
      `Release ${incoming.release} changes the race terms of release ${outgoing.release} (stage_height, altar_threshold), which a live game's heights and altar bars cannot follow`,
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
