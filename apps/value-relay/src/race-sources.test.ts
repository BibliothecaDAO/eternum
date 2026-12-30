import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { RACE_CLAIM_WINDOW_SECONDS } from "@realms-world/value-ledger";

const worldSources = new URL("../../../contracts/l3/world-native/src/", import.meta.url);
const rewardsClass = new URL("../../../contracts/l2/ledger/src/race.cairo", import.meta.url);
const GLORY_WRITE =
  /(?:race_members|account_glory)\.write\(|emit\('(?:RaceMember|AccountGlory)'|glory::(?:credit|carry)\(|race\.contribute\(/g;

function cairoFiles(directory: URL): URL[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return cairoFiles(new URL(`${entry.name}/`, directory));
    return entry.name.endsWith(".cairo") ? [new URL(entry.name, directory)] : [];
  });
}

const gloryWriteSites = () =>
  cairoFiles(worldSources)
    .flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(GLORY_WRITE)].map(
        ([site]) => `${file.pathname.slice(worldSources.pathname.length)} ${site}`,
      ),
    )
    .sort();

it("credits Glory and Progress through one writer: Glory from achievement steps and Renown alone, Progress from the height built in the Deep; an account's lifetime Glory grows only there and by the Season 1 carry", () => {
  expect(gloryWriteSites()).toEqual([
    "logic/achievements.cairo glory::credit(",
    "logic/deep_ticks.cairo race.contribute(",
    "logic/entry.cairo glory::carry(",
    "logic/glory.cairo account_glory.write(",
    "logic/glory.cairo emit('AccountGlory'",
    "logic/glory.cairo emit('RaceMember'",
    "logic/glory.cairo race_members.write(",
    "logic/prizes.cairo glory::credit(",
    "logic/race.cairo glory::credit(",
  ]);
});

it("waits as long as the rewards class does before sweeping unpaid rewards", () => {
  expect(readFileSync(rewardsClass, "utf8")).toContain(
    `pub const RACE_CLAIM_WINDOW_SECONDS: u64 = ${RACE_CLAIM_WINDOW_SECONDS};`,
  );
});
