import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
const sources = ["expeditions", "taxonomy", "resources", "rules", "army_relics"];

/** Compile the pure site formulas. Unrecognized Cairo must fail, never leave a partial preview. */
export function compileSitePreviews(source) {
  const reward = siteRewardRule(source);
  const ruin = ruinStrengthRule(source.army_relics);
  return `// @generated from the site reward and ruin guard formulas in Cairo. Run scripts/generate-site-previews.mjs.
export const RELICS_PER_LAYER = ${ruin.strengths.length};

export function previewRuinGuardBounds(rank: number, depth: number): [number, number] {
  const place = rank - 1 - depth;
  const base = [${ruin.strengths.join(", ")}][place];
  if (base === undefined || place < 0) throw new Error("Relic outside its layer");
  const strength = base * 2 ** depth;
  const spread = strength * ${ruin.spread} / 100;
  return [strength - spread, strength + spread];
}

export function previewSiteReward(category: number, initialGuardCount: bigint, band: boolean, payPercent: number): { resourceType: number; amount: bigint } | null {
  if (band || payPercent === 0) return null;
  const amount = (initialGuardCount * BigInt(payPercent)) / ${reward.divisor}n;
${reward.kinds.map(({ category, resource }) => `  if (category === ${category}) return { resourceType: ${resource}, amount };`).join("\n")}
  return null;
}

`;
}

function ruinStrengthRule(source) {
  const body = functionBody(source, "ruin_strength", "rank:u8,depth:u8", "u128");
  const match = body.match(
    /^assert!\(rank>depth&&rank<=depth\+RELICS_PER_LAYER,"relicoutsideitslayer"\);letbase:u128=matchrank-1-depth\{0=>([0-9_]+),1=>([0-9_]+),_=>([0-9_]+),?\};base\*core::num::traits::Pow::pow\(2_u128,depth.into\(\)\)$/,
  );
  if (!match) throw new Error("Unsupported ruin strength rule; update the preview compiler");
  const strengths = match.slice(1).map(positiveInteger);
  if (Number(constant(source, "RELICS_PER_LAYER")) !== strengths.length)
    throw new Error("Ruin strengths must name one size a relic of the layer");
  return { strengths, spread: constant(source, "RUIN_GUARD_SPREAD_PERCENT") };
}

function siteRewardRule(source) {
  let body = functionBody(
    source.expeditions,
    "site_reward",
    "category:u8,site:ExpeditionSite,band:bool,pay_percent:u16",
    "Option<crate::resources::ResourceAmount>",
  );
  const opening =
    "ifband||pay_percent==0{returnNone;}usecrate::resources::{ESSENCE,LABOR,ResourceAmount,WHEAT};letresource_type=";
  if (!body.startsWith(opening)) throw new Error("Unsupported site_reward opening; update the preview compiler");
  body = body.slice(opening.length);
  const kinds = [];
  while (body.startsWith(kinds.length === 0 ? "if" : "elseif")) {
    const branch = body.match(/^(?:else)?ifcategory==crate::taxonomy::([A-Z_]+)\{([A-Z_]+)\}/);
    if (!branch) throw new Error("Unsupported site_reward branch; update the preview compiler");
    kinds.push({ category: constant(source.taxonomy, branch[1]), resource: constant(source.resources, branch[2]) });
    body = body.slice(branch[0].length);
  }
  const amount = body.match(
    /^else\{returnNone;\};Some\(ResourceAmount\{resource_type,amount:site\.initial_guard_count\*pay_percent\.into\(\)\/([0-9_]+)\}\)$/,
  );
  if (kinds.length === 0 || !amount) throw new Error("Unsupported site_reward amount; update the preview compiler");
  if (new Set(kinds.map(({ category }) => category)).size !== kinds.length)
    throw new Error("Duplicate site reward category");
  return { kinds, divisor: positiveInteger(amount[1]) };
}

function functionBody(source, name, parameters, returns) {
  const declaration = source.match(new RegExp(`^(?:pub )?fn ${name}\\([^]*?^}`, "m"))?.[0];
  if (!declaration) throw new Error(`Missing Cairo function ${name}`);
  const header = declaration.slice(0, declaration.indexOf("{")).replace(/\s+/g, "").replace(/,\)/g, ")");
  if (header.replace(/^pub/, "") !== `fn${name}(${parameters})->${returns}`)
    throw new Error(`Unsupported ${name} signature`);
  return declaration
    .slice(declaration.indexOf("{") + 1, -1)
    .replace(/\/\/[^\n]*/g, "")
    .replace(/\s+/g, "");
}

function constant(source, name) {
  const value = source.match(new RegExp(`^(?:pub )?const ${name}: u(?:8|32|128) = ([0-9_]+);$`, "m"))?.[1];
  if (!value) throw new Error(`Missing Cairo payout constant ${name}`);
  return positiveInteger(value);
}

function positiveInteger(value) {
  const integer = BigInt(value.replaceAll("_", ""));
  if (integer <= 0n) throw new Error("Payout rule requires a positive integer");
  return integer.toString();
}

/** The schema command and the standalone drift check share the same writer. */
export async function generateSitePreviews(check = false) {
  const source = Object.fromEntries(
    await Promise.all(sources.map(async (name) => [name, await readFile(new URL(`src/${name}.cairo`, root), "utf8")])),
  );
  const { format, resolveConfig } = await import("prettier");
  const target = new URL("schema/site-previews.gen.ts", root);
  const output = await format(compileSitePreviews(source), {
    ...(await resolveConfig(fileURLToPath(target))),
    parser: "typescript",
  });
  if (check) {
    if ((await readFile(target, "utf8")) !== output)
      throw new Error(
        "Regenerate site previews from Cairo: node contracts/l3/world-native/scripts/generate-site-previews.mjs",
      );
  } else await writeFile(target, output);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await generateSitePreviews(process.argv.includes("--check"));
