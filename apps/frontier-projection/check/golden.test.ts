import { heapStats } from "bun:jsc";
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { goldenDifferences, recordAnswers } from "./golden";

function hashesOf(answers: Record<string, Record<string, string>>) {
  const recorded = recordAnswers();
  for (const [group, named] of Object.entries(answers))
    for (const [name, answer] of Object.entries(named)) recorded.record(group, name, answer);
  return recorded.hashes();
}

const golden = hashesOf({
  "live /games": { "1 /games": "two games" },
  "live /manifest": { "1 /manifest": "chain" },
  "rules release 42": { game: "rules" },
});

const differing = (answers: Record<string, Record<string, string>>) =>
  goldenDifferences(golden, hashesOf(answers), "out").map((difference) => difference.split(":")[0]);

test("an answer changed, missing or new is named by its group; the same answers are not", () => {
  const same = {
    "live /games": { "1 /games": "two games" },
    "live /manifest": { "1 /manifest": "chain" },
    "rules release 42": { game: "rules" },
  };
  expect(differing(same)).toEqual([]);
  expect(differing({ ...same, "live /games": { "1 /games": "one game" } })).toEqual(["golden live /games"]);
  expect(differing({ ...same, "live /games": { "2 /games": "two games" } })).toEqual(["golden live /games"]);
  expect(differing({ ...same, "live /health": { "1 /health": "ok" } })).toEqual(["golden live /health"]);
  const { "live /manifest": _, ...fewer } = same;
  expect(differing(fewer)).toEqual(["golden live /manifest"]);
});

test("a release golden.json does not hold yet is named until its rules are written there", () => {
  const held = {
    "live /games": { "1 /games": "two games" },
    "live /manifest": { "1 /manifest": "chain" },
    "rules release 42": { game: "rules" },
  };
  expect(differing({ ...held, "rules release 43": { game: "new rules" } })).toEqual(["golden rules release 43"]);
});

test("a group asked for is kept whole, another by its digest and its first thousand characters", () => {
  const long = "x".repeat(1_000) + "the row that moved";
  const directory = mkdtempSync(join(tmpdir(), "herald-answers-"));
  const answers = recordAnswers("live /games");
  answers.record("live /games", "1 /games", long);
  answers.record("live /manifest", "1 /manifest", long);
  answers.keep(directory);
  const kept = (file: string) => readFileSync(join(directory, file), "utf8").trim().split(" ").slice(3).join(" ");
  expect(kept("live-games.txt")).toBe(long);
  expect(kept("live-manifest.txt")).toBe("x".repeat(1_000));
  rmSync(directory, { recursive: true });
});

test("one path answered two ways in a run is reported", () => {
  const answers = recordAnswers();
  answers.record("live /games", "1 /games", "two games");
  answers.record("live /games", "1 /games", "one game");
  expect(answers.repeated).toEqual(["live /games answered 1 /games two ways"]);
});

test("an answer is let go once its first thousand characters are kept", () => {
  const ANSWERS = 100;
  const CHARACTERS = 2_000_000;
  const answers = recordAnswers();
  const held = () => {
    Bun.gc(true);
    return heapStats().heapSize + heapStats().extraMemorySize;
  };
  const before = held();
  for (let index = 0; index < ANSWERS; index++)
    answers.record("live /games", `${index} /games`, Buffer.alloc(CHARACTERS, `answer ${index} `).toString());
  expect(held() - before).toBeLessThan((ANSWERS * CHARACTERS) / 10);
  expect(answers.repeated).toEqual([]);
});
