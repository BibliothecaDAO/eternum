import { readFileSync } from "node:fs";
import type { SeasonOneArchive } from "../../../packages/core/src/sync/season-archives/season-one";
import { PublicError } from "../errors";

const CLIENT_FILE = /[\w.-]+\.(?:js|json)(?=["'`])/g;
const FILES_AT_ONCE = 16;
const MARKING_ROWS = 3;

type ReadText = (path: string) => Promise<string>;

export const boardMarks = (boardFile: string): string[] =>
  (JSON.parse(readFileSync(boardFile, "utf8")) as SeasonOneArchive).realms
    .slice(0, MARKING_ROWS)
    .flatMap(([, , glory, contribution]) => [glory, contribution]);

export async function clientCarries(marks: readonly string[], read: ReadText): Promise<boolean> {
  const entry = filesNamedIn(await read("/"));
  if (entry.length === 0) throw new PublicError("The live site's first page names no client file");
  const seen = new Set(entry);
  for (let next = entry; next.length > 0; ) {
    const texts = await Promise.all(next.slice(0, FILES_AT_ONCE).map((file) => read(`/assets/${file}`)));
    if (texts.some((text) => marks.every((mark) => text.includes(mark)))) return true;
    const found = texts.flatMap(filesNamedIn).filter((file) => !seen.has(file));
    next = [...next.slice(FILES_AT_ONCE), ...new Set(found)];
    found.forEach((file) => seen.add(file));
  }
  return false;
}

const filesNamedIn = (text: string): string[] => [...new Set(text.match(CLIENT_FILE) ?? [])];
