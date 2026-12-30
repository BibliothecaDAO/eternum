import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const publicRoot = resolve(import.meta.dirname, "../public");
const PAGE_BYTES = 65_536;
const CEILING_BYTES = 64 * 1024 * 1024;
const LARGEST_PICTURE_BYTES = (2048 * 2048 * 4 * 4) / 3;
const files = globSync("**/*.wasm", { cwd: publicRoot });

async function memoryOf(file) {
  const memories = [];
  const module = await WebAssembly.compile(readFileSync(resolve(publicRoot, file)));
  const imports = {};
  for (const { module: from, name, kind } of WebAssembly.Module.imports(module)) {
    imports[from] ??= {};
    imports[from][name] = kind === "function" ? () => 0 : undefined;
  }
  const { exports } = await WebAssembly.instantiate(module, imports);
  for (const value of Object.values(exports)) if (value instanceof WebAssembly.Memory) memories.push(value);
  return memories[0];
}

describe("a decoder's memory", () => {
  it("covers both decoders the models are loaded with", () => {
    expect(files.toSorted()).toEqual(["basis-v3/basis_transcoder.wasm", "draco/1.5.7-64mb/draco_decoder.wasm"]);
  });

  it.each(files)("%s may never grow past 64 MB, which a 32-bit browser sets aside whole", async (file) => {
    const memory = await memoryOf(file);
    const pagesLeft = (CEILING_BYTES - memory.buffer.byteLength) / PAGE_BYTES;
    memory.grow(Math.ceil(LARGEST_PICTURE_BYTES / PAGE_BYTES));
    expect(() => memory.grow(pagesLeft)).toThrow(RangeError);
  });
});
