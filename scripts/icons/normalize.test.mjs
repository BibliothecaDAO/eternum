import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { assertIconFill, assertOfficialMark, normalizeMaster, deliverIcon } from "./normalize.mjs";

test("the shipped undersized hammer is rejected and its normalized subject fills every delivery", async () => {
  const original = await readFile(new URL("./fixtures/undersized-hammer.webp", import.meta.url));
  await assert.rejects(assertIconFill(original, "old hammer"), /Undersized icon old hammer/);
  const normalized = await normalizeMaster(original);
  for (const size of [64, 128, 256]) {
    const { fill } = await assertIconFill(await deliverIcon(normalized, size, "hammer"), `hammer/${size}`);
    assert.ok(fill >= 0.85 && fill <= 0.92, `unexpected subject fill ${fill}`);
  }
});

test("faint pixels cannot make a small subject pass the fill check", async () => {
  const image = await sharp(
    Buffer.from(
      '<svg width="100" height="100"><rect width="100" height="100" fill="white" opacity="0.03"/><rect x="35" y="35" width="30" height="30" fill="red"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  await assert.rejects(assertIconFill(image, "faint border"), /30.0% subject fill/);
  const { fill } = await assertIconFill(await normalizeMaster(image));
  assert.ok(fill >= 0.85);
});

test("the live stone, specks and all, and the completed tower's diagonal subject fill each delivery size", async () => {
  for (const [label, path] of [
    ["live stone", "../../apps/game/asset-sources/rss-icons/history/stone.png"],
    ["built tower", "../../apps/game/asset-sources/facets/masters/hyperstructure.png"],
  ]) {
    const master = await normalizeMaster(await readFile(new URL(path, import.meta.url)));
    for (const size of [64, 128, 256]) {
      const { fill } = await assertIconFill(await deliverIcon(master, size, label));
      assert.ok(fill >= 0.85 && fill <= 0.92, `${label} ${size}`);
    }
  }
});

test("a painted master on an opaque tile is refused, while an official badge mark is measured for fill alone", async () => {
  const tile = await sharp(
    Buffer.from(
      '<svg width="100" height="100"><rect width="100" height="100" fill="#3a2a18"/><circle cx="50" cy="50" r="30" fill="gold"/></svg>',
    ),
  )
    .png()
    .toBuffer();
  await assert.rejects(assertIconFill(tile, "tiled painting"), /Opaque icon/);
  await assert.rejects(normalizeMaster(tile), /Opaque icon/);
  const applePay = new URL("../../apps/game/public/tokens/brand-apple-pay.svg", import.meta.url).pathname;
  await assert.rejects(assertIconFill(applePay, "Apple Pay"), /Opaque icon/);
  const { fill } = await assertOfficialMark(applePay, "Apple Pay");
  assert.equal(fill, 1);
});

test("an official mark carrying an embedded metadata block is refused", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mark-"));
  const stamped = join(dir, "stamped.svg");
  await writeFile(
    stamped,
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><metadata><m>signed</m></metadata><rect width="10" height="10" fill="gold"/></svg>',
  );
  await assert.rejects(assertOfficialMark(stamped, "stamped mark"), /Embedded metadata in stamped mark/);
  await rm(dir, { recursive: true });
});
