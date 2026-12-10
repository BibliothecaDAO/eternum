import { expect, it } from "vitest";
import { buildArmyRestedNotification } from "./army-rested";
import { buildDayOpen } from "./day-open";
import { pushGameName } from "./game-name";
import { sharedWords } from "../../types/src/words/table";
import { buildStoryNotification } from "./story-notification";

/** A game as its shard's directory lists it: the registry's name is an id, and the season's number no push names. */
const devcon = { game_id: 1, name: "frontier-1793451600", mode: "frontier", season_number: 0 } as const;
const blitz = { game_id: 4, name: "blitz-1793455200", mode: "blitz", season_number: null } as const;
const ID_LIKE = /0x[\da-f]+|\d{5,}|(?:frontier|blitz)-/i;
const NOW = Date.UTC(2026, 10, 3, 8, 30);

it.each([
  [devcon, sharedWords.gameModeNames.frontier],
  [{ ...devcon, season_number: 1 }, sharedWords.gameModeNames.frontier],
  [{ ...devcon, season_number: null }, sharedWords.gameModeNames.frontier],
  [blitz, sharedWords.gameModeNames.blitz],
  [{ mode: "eternum" }, sharedWords.gameModeNames.eternum],
  [{ mode: null }, sharedWords.brand],
  [undefined, sharedWords.brand],
] as const)("names %o as players do: %s", (game, name) => {
  expect(pushGameName(game)).toBe(name);
});

it("never puts the registry's name, a season's number or another id in a game push", () => {
  const alerts = [
    buildDayOpen({
      chainId: "0xa",
      worldAddress: "0x123",
      gameId: devcon.game_id,
      game: devcon,
      day: 1,
      opensAt: NOW,
      endsAt: NOW + 6 * 3_600_000,
      last: false,
      owner: "0x1",
      sendAt: NOW,
      timeZone: "Asia/Kolkata",
    }),
    buildArmyRestedNotification({
      chainId: "0xa",
      gameId: devcon.game_id,
      fullAt: NOW,
      until: NOW + 3_600_000,
      armies: 2,
      owner: "0x1",
      game: devcon,
      now: NOW,
    })!,
    buildStoryNotification({
      sourceId: "story:v1:0xa:0x123:0x4:0xabc:0x64",
      value: { timestamp: String(NOW / 1000), story: { BlitzFinalized: {} } },
      owner: "0x1",
      game: blitz,
      target: "/g/0xa/4",
      now: NOW,
    })!,
  ];
  expect(alerts.map(({ title, body }) => `${title} / ${body}`)).toEqual([
    "Day 2 is open / Frontier: day ends at 20:00.",
    `${sharedWords.alerts.pushes.armyRested(2).title} / Frontier: ${sharedWords.alerts.pushes.armyRested(2).line}`,
    "Your Blitz ended / Blitz: see where you finished.",
  ]);
  for (const { title, body } of alerts) expect(`${title} ${body}`).not.toMatch(ID_LIKE);
  for (const { title, body } of alerts) expect(`${title} ${body}`).not.toMatch(/Season/);
});
