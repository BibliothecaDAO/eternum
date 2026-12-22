# Frontier combat vectors v3

`frontier-combat-v3.txt` is shared by the Cairo replay and the client forecast test. Whitespace separates unsigned
decimal felts, written one per line for snforge’s text reader. Losses/counts use resource precision (1,000,000,000);
damage coefficients retain Cairo's 64.64 integers.

The header is version (3), exchange count (220), `TroopDamageConfig` in declaration order, `TroopStaminaConfig` in
declaration order, then the army tick interval in seconds. Version 3 adds the ambush flag to each exchange and 20
ambushes after the first 200, whose inputs and outcomes are unchanged from version 2.

Each exchange has 24 fields:

1. Case id, alternate-layer flag, biome id, timestamp, current tick, attacker-is-guard, defender-is-guard, ambush. An
   ambusher strikes first whatever its kind and has no stamina.
2. Attacker: category, tier, count, stamina, updated tick, damage bonus in whole percent.
3. Defender: category, tier, count, stamina, updated tick, damage bonus in whole percent.
4. Attacker loss, defender loss, attacker remaining stamina, defender remaining stamina.

Enum ids use Cairo order (tiers 0/1/2). Even/odd cases are matching surface/Ethereal pairs. The generation seed
is 20260925. Attacker damage bonuses cover 0/10/20/30/40 percent; defender guards have none. The Cairo adapter converts
whole percent to the existing boost numerator by multiplying by 100, with expiry after this exchange. Other boosts,
initial cooldown and both die rolls are zero. Losses are clamped to starting troops.

Regenerate the inputs and record the contract outcomes with `build.sh combat-vectors-write <rev>`, then apply the
`combat-vectors.patch` it leaves. `test-combat` replays them.

The frontend reads the same file and compares exact scaled losses using its fixed-point implementation. A separate Cairo
context regression checks that disabled dice stay zero for distinct random roots on both layers. The fixture's zero-roll
arithmetic alone would not prove the production rule gate.
