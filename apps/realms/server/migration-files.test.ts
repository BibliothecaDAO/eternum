import { readdirSync } from "node:fs";
import { expect, it } from "vitest";

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;
const APPLIED_BEFORE_THIS_CHECK = [["0033_apns_devices.sql", "0033_shares.sql"]];

const filesSharingANumber = (files: readonly string[]) => {
  const byNumber = new Map<string, string[]>();
  for (const file of files) byNumber.set(file.slice(0, 4), [...(byNumber.get(file.slice(0, 4)) ?? []), file]);
  return [...byNumber.values()].filter((same) => same.length > 1);
};

it("gives every migration since 0033 its own number, so two changes that each took the next one refuse to land together", () => {
  const files = readdirSync(new URL("../migrations/", import.meta.url)).sort();
  expect(files.length).toBeGreaterThan(80);
  expect(files.filter((file) => !MIGRATION_FILE.test(file))).toEqual([]);
  expect(filesSharingANumber(files)).toEqual(APPLIED_BEFORE_THIS_CHECK);
});

it("names both files when two migrations share a number", () => {
  expect(
    filesSharingANumber([
      "0082_layerswap_route_check.sql",
      "0083_keep_retired_rail_payments.sql",
      "0083_season_thanks_seen.sql",
    ]),
  ).toEqual([["0083_keep_retired_rail_payments.sql", "0083_season_thanks_seen.sql"]]);
});
