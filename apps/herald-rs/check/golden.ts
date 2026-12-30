import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const GOLDEN = join(import.meta.dir, "golden.json");

const KEPT_CHARACTERS = 1_000;

type Golden = Record<string, string>;

const digest = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 32);

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

const withoutItsSource = (slice: string) => Buffer.from(slice, "utf16le").toString("utf16le");

export function recordAnswers(wholeGroup?: string) {
  const groups = new Map<string, Map<string, string>>();
  const repeated: string[] = [];
  return {
    record(group: string, name: string, answer: string) {
      const answers = groups.get(group) ?? new Map<string, string>();
      const kept = `${digest(answer)} ${group === wholeGroup ? answer : withoutItsSource(answer.slice(0, KEPT_CHARACTERS))}`;
      if (answers.has(name) && answers.get(name) !== kept) repeated.push(`${group} answered ${name} two ways`);
      groups.set(group, answers.set(name, kept));
    },
    repeated,
    hashes(): Golden {
      return Object.fromEntries([...groups].sort(([left], [right]) => (left < right ? -1 : 1)).map(hashedGroup));
    },
    keep(directory: string) {
      mkdirSync(directory, { recursive: true });
      for (const [group, answers] of groups)
        writeFileSync(join(directory, `${group.replaceAll(/\W+/g, "-")}.txt`), lines(answers).join("\n") + "\n");
    },
  };
}

export type Answers = ReturnType<typeof recordAnswers>;

const lines = (answers: Map<string, string>) => [...answers].map(([name, answer]) => `${name} ${answer}`).sort();

function hashedGroup([group, answers]: [string, Map<string, string>]): [string, string] {
  const digests = [...answers].map(([name, answer]) => `${name} ${answer.slice(0, answer.indexOf(" "))}`).sort();
  return [group, `${answers.size} ${digest(digests.join("\n"))}`];
}

export const readGolden = () => JSON.parse(readFileSync(GOLDEN, "utf8")) as Golden;

export const writeGolden = (hashes: Golden) => writeFileSync(GOLDEN, JSON.stringify(hashes, null, 2) + "\n");

export function goldenDifferences(golden: Golden, hashes: Golden, answersKept: string): string[] {
  return [...new Set([...Object.keys(golden), ...Object.keys(hashes)])]
    .filter((group) => golden[group] !== hashes[group])
    .map(
      (group) =>
        `golden ${group}: ${hashes[group] ?? "no answer"}, golden.json holds ${golden[group] ?? "none"}; ${answersKept} names each answer; check.ts --whole '${group}' keeps them whole`,
    );
}
