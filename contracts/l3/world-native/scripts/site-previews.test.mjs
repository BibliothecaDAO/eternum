import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { compileSitePreviews, generateSitePreviews } from "./generate-site-previews.mjs";

const root = new URL("../", import.meta.url);
const source = Object.fromEntries(
  await Promise.all(
    ["expeditions", "taxonomy", "resources"].map(async (name) => [
      name,
      await readFile(new URL(`src/${name}.cairo`, root), "utf8"),
    ]),
  ),
);

test("the shipped site previews match the current Cairo payout functions", async () => {
  await generateSitePreviews(true);
});

test("a new category or a changed resource or divisor comes from Cairo", () => {
  const changed = {
    ...source,
    expeditions: source.expeditions
      .replace("pay_percent.into() / 100 }", "pay_percent.into() / 200 }")
      .replace(
        "ESSENCE\n    } else {",
        "ESSENCE\n    } else if category == crate::taxonomy::RUIN_CATEGORY {\n        LABOR\n    } else {",
      ),
    resources: source.resources.replace("WHEAT: u8 = 35", "WHEAT: u8 = 22"),
    taxonomy: source.taxonomy.replace("BEASTS_CATEGORY: u8 = 11", "BEASTS_CATEGORY: u8 = 12"),
  };
  const output = compileSitePreviews(changed);
  assert.match(output, /BigInt\(payPercent\)\) \/ 200n/);
  assert.match(output, /category === 12\) return \{ resourceType: 22, amount \}/);
  assert.match(output, /category === 10\) return \{ resourceType: 23, amount \}/);
});

test("a missing beast resource rule cannot match today's generated payout", () => {
  const old = {
    ...source,
    expeditions: source.expeditions.replace(
      / else if category == crate::taxonomy::BEASTS_CATEGORY \{[^]*?\n    \}/,
      "",
    ),
  };
  assert.notEqual(compileSitePreviews(old), compileSitePreviews(source));
  assert.doesNotMatch(compileSitePreviews(old), /category === 11/);
});

test("unsupported formulas, missing constants and changed signatures refuse generation", () => {
  for (const changed of [
    { expeditions: source.expeditions.replace("pay_percent.into() / 100 }", "pay_percent.into() / 100 + 1 }") },
    { expeditions: source.expeditions.replace("if band || pay_percent == 0 {", "if pay_percent == 0 {") },
    { resources: source.resources.replace("pub const LABOR: u8 = 23;", "") },
    { expeditions: source.expeditions.replace("band: bool, pay_percent: u16", "band: bool, pay_percent: u32") },
  ]) {
    for (const [name, input] of Object.entries(changed)) assert.notEqual(input, source[name]);
    assert.throws(() => compileSitePreviews({ ...source, ...changed }), /Unsupported|Missing/);
  }
});

test("the preview pays each kind the same share, and a band or a ring that pays nothing gives none", async () => {
  const { previewSiteReward } = await import(
    `data:text/javascript;base64,${Buffer.from(ts.transpileModule(compileSitePreviews(source), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText).toString("base64")}`
  );
  for (const [category, resourceType] of [
    [11, 35],
    [7, 23],
    [9, 38],
  ])
    assert.deepEqual(previewSiteReward(category, 2_000_000_000_001n, false, 75), {
      resourceType,
      amount: 1_500_000_000_000n,
    });
  assert.equal(previewSiteReward(11, 2_000_000_000_000n, true, 75), null);
  assert.equal(previewSiteReward(11, 2_000_000_000_000n, false, 0), null);
  assert.equal(previewSiteReward(10, 2_000_000_000_000n, false, 75), null);
});
