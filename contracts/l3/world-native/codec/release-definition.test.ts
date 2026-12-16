import { describe, expect, it } from "bun:test";
import releaseArchive from "../schema/release-definitions.json";
import { NATIVE_RELEASES } from "../../../../deploy/release/native-release";
import {
  RELEASE_DEFINITIONS,
  archiveOutgoingRelease,
  assertLiveGamesCanFollow,
  releaseDefinitionText,
  rewrittenReleases,
} from "./release-definition";

const clockRules = {
  tick_config: { armies_tick_in_seconds: 120, delivery_tick_in_seconds: 180 },
  day_unit_seconds: 14400,
  mode_rules: 262305,
};

describe("the release definitions", () => {
  it("reads back exactly the definition a release file holds", () => {
    const { releases, definition } = releaseArchive[0]!;
    const release = releases[0]!;
    expect(releaseDefinitionText(release, RELEASE_DEFINITIONS.get(release))).toBe(
      releaseDefinitionText(release, definition),
    );
  });

  it("archives the outgoing release once, beside the releases that share its definition, and refuses a release older than the archive's", () => {
    const file = (release: number) => ({ release, definition: { rules: clockRules } });
    const archive = [{ releases: [21, 22], definition: { rules: clockRules } }];
    const outgoing = file(23);
    const cut = archiveOutgoingRelease(archive, outgoing, file(24));
    expect(cut).toEqual([{ releases: [21, 22, 23], definition: { rules: clockRules } }]);
    expect(archiveOutgoingRelease(cut, outgoing, file(24))).toBe(cut);
    expect(archiveOutgoingRelease(archive, outgoing, file(23))).toBe(archive);
    expect(() => archiveOutgoingRelease(archive, outgoing, file(22))).toThrow("Release 22 cannot follow release 23");
    const retuned = { release: 24, definition: { rules: { ...clockRules, extra: 1 } } };
    expect(archiveOutgoingRelease(cut, retuned, file(25))).toEqual([
      { releases: [21, 22, 23], definition: { rules: clockRules } },
      { releases: [24], definition: { rules: { ...clockRules, extra: 1 } } },
    ]);
  });

  it("refuses an archived release whose numbers change, or that is archived with numbers its line never held", () => {
    const registered = { rules: clockRules };
    const retuned = { rules: { ...clockRules, day_unit_seconds: 7200 } };
    const archived = (definition: unknown) => [{ releases: [49], definition }];
    const bumped = {
      commit: "bump",
      archive: archived(registered),
      heldBefore: [{ release: 49, definition: registered }],
    };
    expect(rewrittenReleases([bumped])).toEqual([]);
    expect(rewrittenReleases([{ ...bumped, archive: archived(retuned) }])).toEqual([
      "bump archives release 49 with numbers the line did not hold under it",
    ]);
    expect(rewrittenReleases([bumped, { commit: "edit", archive: archived(retuned), heldBefore: [] }])).toEqual([
      "edit rewrites the archived release 49",
    ]);
  });

  it("refuses a release that changes the game clock a live game runs on", () => {
    const rules = clockRules;
    const outgoing = { release: 33, definition: { rules } };
    const changed = [
      { ...rules, tick_config: { ...rules.tick_config, armies_tick_in_seconds: 60 } },
      { ...rules, day_unit_seconds: 7200 },
      { ...rules, mode_rules: rules.mode_rules + 1 },
    ];
    for (const next of changed)
      expect(() => assertLiveGamesCanFollow(outgoing, { release: 34, definition: { rules: next } })).toThrow(
        "Release 34 changes the game clock of release 33",
      );
    expect(() =>
      assertLiveGamesCanFollow(outgoing, { release: 34, definition: { rules: { ...rules, extra: 1 } } }),
    ).not.toThrow();
  });

  it("refuses a release that changes the race terms a live game's heights and altar bars were built on", () => {
    const economy = { race: { Some: { stage_height: 2000 } }, deep: { Some: { altar_threshold: 1000 } } };
    const outgoing = { release: 36, definition: { rules: clockRules, economy } };
    const changed = [
      { ...economy, race: { Some: { stage_height: 1500 } } },
      { ...economy, deep: { Some: { altar_threshold: 800 } } },
    ];
    for (const next of changed)
      expect(() =>
        assertLiveGamesCanFollow(outgoing, { release: 37, definition: { rules: clockRules, economy: next } }),
      ).toThrow("Release 37 changes the race terms of release 36");
    const retuned = { ...economy, quests: { Some: { essence: 1000 } } };
    expect(() =>
      assertLiveGamesCanFollow(outgoing, { release: 37, definition: { rules: clockRules, economy: retuned } }),
    ).not.toThrow();
  });

  it("holds a rule definition for every release from the oldest archived one through the current release", () => {
    const releases = [...RELEASE_DEFINITIONS.keys()].sort((left, right) => left - right);
    const oldest = releases[0]!;
    const current = Math.max(...Object.values(NATIVE_RELEASES).map(({ release }) => release));
    expect(releases).toEqual(Array.from({ length: current - oldest + 1 }, (_, index) => oldest + index));
  });

  it("archives each distinct rule definition once", () => {
    const definitions = releaseArchive.map(({ definition }) => JSON.stringify(definition));
    expect(new Set(definitions).size).toBe(definitions.length);
  });
});
