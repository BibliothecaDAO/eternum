import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createServer } from "vite";

const app = fileURLToPath(new URL("..", import.meta.url));
const server = await createServer({ configFile: false, logLevel: "silent", appType: "custom" });
const { seasonBadgeOf, seasonDatesOf, seasonStatusOf } = await server.ssrLoadModule(
  join(app, "docs/utils/season-status.ts"),
);
await server.close();

const OPENS = Date.UTC(2026, 11, 2, 12) / 1_000;
const ENDS = Date.UTC(2027, 0, 5, 12) / 1_000;

const game = (name, status, season_number, start, end) => ({
  game_id: season_number ?? 9,
  name,
  status,
  season_number,
  clock: { start_main_at: start, start_settling_at: start, end_at: end, scheduled_end_at: end },
});

const directory = [
  game("testnet-1795521600", "Live", null, OPENS - 86_400 * 8, ENDS),
  game("frontier-1796212800", "Live", 1, OPENS, ENDS),
];

const at = (seconds) => seconds * 1_000;

test("the season reads as opening before its start, with its start date", () => {
  const status = seasonStatusOf(directory, at(OPENS - 60));
  assert.equal(seasonBadgeOf(status), "Season 1 · Opens 2 December 2026 12:00 UTC");
  assert.equal(seasonDatesOf(status), "Opens 2 December 2026 12:00 UTC, ends 5 January 2027 12:00 UTC");
});

test("the season reads as live from its start until its end, ignoring the testnet game", () => {
  for (const now of [OPENS, ENDS - 1]) {
    const status = seasonStatusOf(directory, at(now));
    assert.equal(seasonBadgeOf(status), "Season 1 · Live now");
    assert.equal(seasonDatesOf(status), "Live now: opened 2 December 2026 12:00 UTC, ends 5 January 2027 12:00 UTC");
  }
});

test("the season reads as ended from its end", () => {
  const status = seasonStatusOf(directory, at(ENDS));
  assert.equal(seasonBadgeOf(status), "Season 1 · Ended");
  assert.equal(seasonDatesOf(status), "Ran 2 December 2026 12:00 UTC to 5 January 2027 12:00 UTC");
});

test("a directory without a season game has no season status", () => {
  assert.equal(seasonStatusOf(directory.slice(0, 1), at(OPENS)), null);
});
