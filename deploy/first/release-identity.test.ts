import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as processTools from "./process";
import { PrivateStore } from "./private-store";
import { readReleaseIdentity, recordReleaseIdentity } from "./release-identity";
import { environments } from "./settings";
import { NATIVE_RELEASES, RELEASE_NAMES, type ReleaseName } from "../release/native-release";
import pinned from "../../contracts/l3/world-native/release-classes.json";
import schema from "../../contracts/l3/world-native/schema/schema.json";

const commit = "c".repeat(40);
const built = "b".repeat(40);
const target = environments.dev;
const temporary: string[] = [];
afterEach(() => {
  mock.restore();
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});
function store() {
  const base = mkdtempSync(join(tmpdir(), "release-identity-test-"));
  temporary.push(base);
  mkdirSync(join(base, "repository"));
  return new PrivateStore(join(base, "private"), join(base, "repository"), true);
}
/** The box's build record as `release.json` holds it, written by the box half at `commit`. */
const shipped = (name: ReleaseName, releaseId: number = NATIVE_RELEASES[name].release) => ({
  family: NATIVE_RELEASES[name].family as number,
  releaseId,
  schema: schema.identity,
  migrationClassHash: "0x0",
  classes: { games: "0x7c78", logic: pinned[name].logic as Record<string, string>, account: "0x1", verifier: "0x2" },
});
const boxBuild = (buildCommit: string, releases = RELEASE_NAMES.map((name) => shipped(name))) => ({
  commit: buildCommit,
  releases,
  images: { init: "sha256:1" },
});
const IDENTITIES = RELEASE_NAMES.map((name) => ({
  releaseId: NATIVE_RELEASES[name].release,
  schema: schema.identity,
  logic: pinned[name].logic,
  migration: "0x0",
}));
const CHAIN = "0x5245414c4d535f444556";
function box(record: unknown, native: unknown = record && { shard: { chainId: CHAIN } }) {
  const calls: processTools.Command[] = [];
  spyOn(processTools, "command").mockImplementation(async (spec) => {
    calls.push(spec);
    if (spec.argv[0] === "ssh")
      return JSON.stringify(String(spec.input).includes("native-world.json") ? native : record);
    return "";
  });
  return calls;
}

test("the box's build of this very commit is the release the deploy carries", async () => {
  const value = store();
  const calls = box(boxBuild(commit));
  await recordReleaseIdentity(value, target, commit);
  expect(readReleaseIdentity(value, commit)).toEqual({ releases: IDENTITIES, chainId: CHAIN });
  expect(calls).toHaveLength(2);
  expect(calls.every((call) => call.argv.includes(target.box))).toBe(true);
  expect(String(calls[0]!.input)).toContain(`${target.runDirectory}/release.json`);
  expect(String(calls[1]!.input)).toContain(`${target.runDirectory}/data/native-world.json`);
});

test("another commit's box build stands for this one when it built the classes and schema this commit pins", async () => {
  const value = store();
  const calls = box(boxBuild(built));
  await recordReleaseIdentity(value, target, commit);
  expect(readReleaseIdentity(value, commit)).toEqual({ releases: IDENTITIES, chainId: CHAIN });
  expect(calls.every((call) => call.argv.includes(target.box))).toBe(true);
});

const frontier = shipped("frontier");
const blitz = shipped("blitz");
const frontierLogic = pinned.frontier.logic;
test.each([
  [
    "another season class",
    [{ ...frontier, classes: { ...frontier.classes, logic: { ...frontierLogic, season: "0x1" } } }, blitz],
    "frontier season",
  ],
  [
    "a class this commit does not pin",
    [{ ...frontier, classes: { ...frontier.classes, logic: { ...frontierLogic, moat: "0x1" } } }, blitz],
    "frontier moat",
  ],
  [
    "no logic class",
    [{ ...frontier, classes: { ...frontier.classes, logic: {} } }, blitz],
    `frontier ${Object.keys(frontierLogic).join(", ")}`,
  ],
  ["another schema", [{ ...frontier, schema: "0".repeat(64) }, blitz], "frontier schema"],
  [
    "another Blitz season class",
    [frontier, { ...blitz, classes: { ...blitz.classes, logic: { ...pinned.blitz.logic, season: "0x1" } } }],
    "blitz season",
  ],
])("a box build of %s is refused by name, and nothing is recorded", async (_difference, releases, named) => {
  const value = store();
  box(boxBuild(built, releases));
  await expect(recordReleaseIdentity(value, target, commit)).rejects.toThrow(
    `The box half built ${built.slice(0, 11)}, whose ${named} differ from the ones this commit pins. Run the box half at this commit first.`,
  );
  expect(() => readReleaseIdentity(value, commit)).toThrow("No release identity was read for this commit");
});

test.each([
  [
    "another release number",
    { commit, releases: [shipped("frontier", NATIVE_RELEASES.frontier.release - 1), blitz] },
    `The box half built frontier release ${NATIVE_RELEASES.frontier.release - 1}; this commit ships release ${NATIVE_RELEASES.frontier.release}.`,
  ],
  [
    "the Frontier alone",
    { commit, releases: [frontier] },
    `The box half built no blitz release; this commit ships release ${NATIVE_RELEASES.blitz.release}.`,
  ],
  [
    "one release a commit, before every family shipped in one",
    { commit, releaseId: 43, schema: schema.identity },
    `The box half built no frontier release; this commit ships release ${NATIVE_RELEASES.frontier.release}.`,
  ],
])("a box build of %s is refused", async (_case, build, refusal) => {
  box(build);
  await expect(recordReleaseIdentity(store(), target, commit)).rejects.toThrow(refusal);
});

test("a box that never built records no release, which the launch Worker accepts only without an active shard", async () => {
  const value = store();
  box(null);
  await recordReleaseIdentity(value, target, commit);
  expect(readReleaseIdentity(value, commit)).toEqual({ releases: null, chainId: null });
});

test("a box that built but never prepared its shard records its release without a chain", async () => {
  const value = store();
  box(boxBuild(commit), null);
  await recordReleaseIdentity(value, target, commit);
  expect(readReleaseIdentity(value, commit)).toEqual({ releases: IDENTITIES, chainId: null });
});

test("an identity read for another commit never stands in for this one", async () => {
  const value = store();
  box(boxBuild(built));
  await recordReleaseIdentity(value, target, built);
  expect(() => readReleaseIdentity(value, commit)).toThrow("No release identity was read for this commit");
});
