import { expect, test } from "bun:test";
import { openGame, readOpenGames } from "./games";

const SAVED = {
  frontier: { startsAt: "2026-12-20T12:00:00Z", endsAt: "2026-12-21T12:00:00Z", speed: 4 },
  blitz: { startsAt: "2026-12-20T12:00:00Z", players: ["0x11", "0x22"] },
};
const saved = (games: unknown) => ({ read: <T>() => games as T });
const run = (status: string, gameId?: number) =>
  ({ status, environment: "madara.blitz", gameName: "blitz-1", artifacts: { gameId } }) as never;

test("the saved games are read whole, and a missing date, speed or player stops before anything is deployed", () => {
  expect(readOpenGames(saved(SAVED))).toEqual(SAVED);
  expect(() => readOpenGames(saved(undefined))).toThrow("Frontier start and end and the Blitz start");
  expect(() => readOpenGames(saved({ ...SAVED, frontier: { ...SAVED.frontier, speed: undefined } }))).toThrow(
    "Frontier speed",
  );
  expect(() => readOpenGames(saved({ ...SAVED, blitz: { ...SAVED.blitz, players: ["name"] } }))).toThrow(
    "Blitz players",
  );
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
