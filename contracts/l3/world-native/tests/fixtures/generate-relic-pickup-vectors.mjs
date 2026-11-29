import { readFileSync, writeFileSync } from "node:fs";

const vectors = JSON.parse(readFileSync(new URL("relic-pickup.json", import.meta.url), "utf8"));
const outcomeTags = {
  carried: 0,
  replaced_carried: 1,
  merged_carried: 2,
  lost: 3,
  extended_active: 4,
  replaced_active: 5,
};
const fields = vectors.cases.flatMap((row) => [
  row.seconds_per_rank,
  row.now,
  row.effect_rank,
  row.effect_expires_at ?? 0,
  row.carried,
  row.found,
  row.effect_rank_after,
  row.effect_expires_at_after ?? 0,
  row.carried_after,
  row.step === "lost" && row.effect_expires_at > row.now ? 6 : outcomeTags[row.step],
]);
if (fields.some((value) => !Number.isSafeInteger(value))) throw new Error("Invalid relic pickup vector");
writeFileSync(new URL("relic-pickup.txt", import.meta.url), fields.join("\n") + "\n");
