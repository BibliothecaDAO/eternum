import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { FRONTIER_SOUNDS } from "@/audio/config/frontier-sounds";
import { getAllAssets } from "@/audio/config/registry";

it("ships every registered file and uses every shipped Frontier take", () => {
  const root = join(__dirname, "../public/sound");
  const disk = new Set(readdirSync(root, { recursive: true, encoding: "utf8" }).map((file) => "/sound/" + file));
  const original = getAllAssets().flatMap((a) => [a.url, ...(a.variations ?? [])]);
  const takes = new Set<string>(Object.values(FRONTIER_SOUNDS).flatMap((s) => s.files.map((f) => f.url)));
  expect(nonEmpty([...original, ...takes]).filter((file) => !disk.has(file))).toEqual([]);
  expect(
    nonEmpty(disk).filter((file) => file.startsWith("/sound/frontier/") && file.includes(".") && !takes.has(file)),
  ).toEqual([]);
});
