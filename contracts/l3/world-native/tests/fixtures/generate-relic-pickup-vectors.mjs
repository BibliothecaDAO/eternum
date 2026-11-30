import { writeFileSync } from "node:fs";

const topRank = 5;

function pickup(effectRank, expiresAt, carried, found, now, perRank) {
  if (effectRank > 0 && now < expiresAt) {
    if (found === effectRank) return [effectRank, expiresAt + perRank * found, 0, "extended_active"];
    if (found > effectRank) return [0, null, found, "replaced_active"];
    return [effectRank, expiresAt, 0, "lost"];
  }
  if (carried === 0) return [effectRank, expiresAt, found, "carried"];
  if (found === carried && carried < topRank) return [effectRank, expiresAt, carried + 1, "merged_carried"];
  if (found > carried) return [effectRank, expiresAt, found, "replaced_carried"];
  return [effectRank, expiresAt, carried, "lost"];
}

const cases = [];
const now = 1_000_000;
for (const perRank of [1800, 450]) {
  for (let effectRank = 0; effectRank <= topRank; effectRank++) {
    const ends = effectRank === 0 ? [null] : [now + 60, now + 600, now, now - 1];
    for (const expiresAt of ends) {
      const active = effectRank > 0 && now < expiresAt;
      for (let carried = 0; carried <= (active ? 0 : topRank); carried++) {
        for (let found = 1; found <= topRank; found++) {
          const [rankAfter, expiresAfter, carriedAfter, step] = pickup(
            effectRank,
            expiresAt,
            carried,
            found,
            now,
            perRank,
          );
          if (rankAfter > 0 && now < expiresAfter && carriedAfter > 0)
            throw new Error("A relic cannot be carried while its effect is active");
          cases.push({
            seconds_per_rank: perRank,
            now,
            effect_rank: effectRank,
            effect_expires_at: expiresAt,
            carried,
            found,
            effect_rank_after: rankAfter,
            effect_expires_at_after: expiresAfter,
            carried_after: carriedAfter,
            step,
          });
        }
      }
    }
  }
}

const outcomeTags = {
  carried: 0,
  replaced_carried: 1,
  merged_carried: 2,
  lost: 3,
  extended_active: 4,
  replaced_active: 5,
};
const fields = cases.flatMap((row) => [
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
writeFileSync(new URL("relic-pickup.json", import.meta.url), JSON.stringify({ top_rank: topRank, cases }, null, 1));
writeFileSync(new URL("relic-pickup.txt", import.meta.url), fields.join("\n") + "\n");
