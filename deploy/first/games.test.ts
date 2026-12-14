import { expect, test } from "bun:test";
import { openGame, readOpenGames } from "./games";
import { environments } from "./settings";

const SAVED = {
  frontier: { startsAt: "2026-12-20T12:00:00Z", endsAt: "2026-12-21T12:00:00Z", speed: 4 },
  blitz: { startsAt: "2026-12-20T12:00:00Z", players: ["0x11", "0x22"] },
};
const saved = (games: unknown) => ({ read: <T>() => games as T });
const run = (status: string, gameId?: number) =>
  ({ status, environment: "madara.blitz", gameName: "blitz-1", artifacts: { gameId } }) as never;

test("the saved games are read whole, and a missing date, speed or player stops before anything is deployed", () => {
  expect(readOpenGames(saved(SAVED), environments.dev)).toEqual(SAVED);
  expect(() => readOpenGames(saved(undefined), environments.dev)).toThrow("Frontier start and end and the Blitz start");
  expect(() =>
    readOpenGames(saved({ ...SAVED, frontier: { ...SAVED.frontier, speed: undefined } }), environments.dev),
  ).toThrow("Frontier speed");
  const withPlayers = (players?: string[]) => () =>
    readOpenGames(saved({ ...SAVED, blitz: { ...SAVED.blitz, players } }), environments.dev);
  expect(withPlayers()).toThrow("at least one player");
  expect(withPlayers(["name"])).toThrow("game account address");
  expect(withPlayers(["0x11", "0x011"])).toThrow("each player once");
});

test("a game the launch service would refuse stops before anything is deployed, and a long Frontier names its latest end", () => {
  const refusal = (changes: { frontier?: object; blitz?: object }, target = environments.dev) => {
    const games = {
      frontier: { ...SAVED.frontier, speed: 1, ...changes.frontier },
      blitz: { ...SAVED.blitz, ...changes.blitz },
    };
    return () => readOpenGames(saved(games), target);
  };
  expect(refusal({ frontier: { endsAt: "2027-01-22T20:00:00Z" } })).not.toThrow();
  expect(refusal({ frontier: { endsAt: "2027-01-22T20:02:00Z" } })).toThrow("it ends by 2027-01-22T20:00:00.000Z");
  expect(refusal({ frontier: { startsAt: "2026-12-20T12:01:00Z" } })).toThrow("starts on a 120 s tick");
  expect(refusal({ frontier: { speed: 5 } })).toThrow("testnet_speed_5_unknown");
  expect(refusal({ frontier: { speed: 4 } }, environments.production)).toThrow("testnet_speed_staging_only");
  expect(refusal({ blitz: { startsAt: "2026-12-20T12:00:31Z" } })).not.toThrow();
  expect(refusal({ blitz: { startsAt: "2026-12-20T12:00:30.500Z" } })).toThrow("starts on a whole second");
});

test("opening a game waits for its run, and opening it again answers the same game without waiting", async () => {
  const asked: string[] = [];
  const answers = [run("queued"), run("running"), run("complete", 7)];
  const operator = async (path: string) => {
    asked.push(path);
    return answers.length > 1 ? answers.shift()! : answers[0]!;
  };
  expect(await openGame(operator, "blitz-games", {}, async () => {})).toBe(7);
  expect(await openGame(operator, "blitz-games", {}, async () => {})).toBe(7);
  expect(asked).toEqual(["blitz-games", "runs/madara.blitz/blitz-1", "runs/madara.blitz/blitz-1", "blitz-games"]);
});

test("a run that failed stops the command by the game's name", async () => {
  await expect(openGame(async () => run("attention"), "blitz-games", {})).rejects.toThrow("blitz-1 was not created");
});
