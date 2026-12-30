import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { FRONTIER_SOUNDS } from "@/audio/config/frontier-sounds";
import { getAllAssets } from "@/audio/config/registry";

it("ships every registered file and uses every shipped Frontier take", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "public/sound"], {
    cwd: join(__dirname, ".."),
    encoding: "utf8",
  });
  const shipped = new Set(
    files
      .split("\0")
      .filter(Boolean)
      .map((file) => file.slice("public".length)),
  );
  const original = getAllAssets().flatMap((a) => [a.url, ...(a.variations ?? [])]);
  const takes = new Set<string>(Object.values(FRONTIER_SOUNDS).flatMap((s) => s.files.map((f) => f.url)));
  expect(nonEmpty([...original, ...takes]).filter((file) => !shipped.has(file))).toEqual([]);
  expect(nonEmpty(shipped).filter((file) => file.startsWith("/sound/frontier/") && !takes.has(file))).toEqual([]);
});
