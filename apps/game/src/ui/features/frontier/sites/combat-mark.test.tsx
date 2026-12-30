import { expect, it } from "vitest";
import { resolveFirstStrike } from "@bibliothecadao/eternum";
import { TroopType } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { beastMarkOf } from "./combat-mark";

it("marks every beast's class as Melee or Ranged, its tip telling strike order alone", () => {
  expect(words.combatMark).toEqual({ blade: "Melee", bow: "Ranged" });
  const expected = { Knight: "blade", Paladin: "blade", Archer: "bow" } satisfies Record<
    TroopType,
    keyof typeof words.combatMark
  >;
  for (const category of Object.values(TroopType)) {
    const { label, icon, tip } = beastMarkOf(category);
    expect([label, icon, tip]).toEqual([
      words.combatMark[expected[category]],
      `combat-${expected[category]}`,
      words.beastMarkTips[expected[category]],
    ]);
    expect(tip).not.toMatch(/full damage|hits together/i);
  }
});

it("marks Ranged as hitting first only against Melee through the core rule", () => {
  expect(resolveFirstStrike("Archer", "Knight")).toBe("attacker");
  expect(resolveFirstStrike("Knight", "Archer")).toBe("defender");
  expect(resolveFirstStrike("Knight", "Knight")).toBeNull();
  expect(resolveFirstStrike("Archer", "Archer")).toBeNull();
});
