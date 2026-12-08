import { existsSync, readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GAME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export function sourceLocator(distDir, gameDir = GAME_DIR) {
  const chunks = new Map();
  const chunkOf = (source) => {
    if (!chunks.has(source)) chunks.set(source, readChunk(join(distDir, source)));
    return chunks.get(source);
  };
  return (source, at) => {
    const chunk = source && Number.isInteger(at) && at >= 0 ? chunkOf(source) : null;
    const entry = chunk?.map.findEntry(...lineAndColumn(chunk.code, at));
    if (!entry?.originalSource) return null;
    const original = resolve(chunk.directory, entry.originalSource.replace(/^file:\/\//, ""));
    return `${relative(gameDir, original)}:${entry.originalLine + 1}`;
  };
}

const readChunk = (file) =>
  existsSync(file) && existsSync(`${file}.map`)
    ? {
        code: readFileSync(file, "utf8"),
        directory: dirname(file),
        map: new SourceMap(JSON.parse(readFileSync(`${file}.map`, "utf8"))),
      }
    : null;

const lineAndColumn = (code, at) => {
  const before = code.slice(0, at);
  const lineStart = before.lastIndexOf("\n") + 1;
  return [before.split("\n").length - 1, at - lineStart];
};
