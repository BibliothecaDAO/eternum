import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { RACE_CLAIM_WINDOW_SECONDS } from "@realms-world/value-ledger";

const worldSources = new URL("../../../contracts/l3/world-native/src/", import.meta.url);
const rewardsClass = new URL("../../../contracts/l2/ledger/src/race.cairo", import.meta.url);
const GLORY_WRITE =
  /(?:race_members|account_glory)\.write\(|emit\('(?:RaceMember|AccountGlory)'|race\.credit\(|DeepRaceTrait::credit\(|glory::(?:credit|carry|win|settle_win|bane_day_done)\(/g;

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

it("credits Glory through one writer, from play alone: Deep sites, altars and stages, ruins, site takes, beast bands, Bane days; an account's lifetime Glory grows only there and by the Season 1 carry", () => {
  expect(gloryWriteSites()).toEqual([
    "logic/army_relics.cairo glory::win(",
    "logic/combat.cairo glory::win(",
    "logic/deep_ticks.cairo race.credit(",
    "logic/entry.cairo glory::carry(",
    "logic/glory.cairo account_glory.write(",
    "logic/glory.cairo emit('AccountGlory'",
    "logic/glory.cairo emit('RaceMember'",
    "logic/glory.cairo race_members.write(",
    "logic/quests.cairo glory::bane_day_done(",
    "logic/race.cairo glory::credit(",
    "logic/race.cairo glory::settle_win(",
    "logic/resources_domain.cairo glory::win(",
  ]);
});

it("waits as long as the rewards class does before sweeping unpaid rewards", () => {
  expect(readFileSync(rewardsClass, "utf8")).toContain(
    `pub const RACE_CLAIM_WINDOW_SECONDS: u64 = ${RACE_CLAIM_WINDOW_SECONDS};`,
  );
});
