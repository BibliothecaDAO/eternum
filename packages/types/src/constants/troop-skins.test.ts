import { expect, it } from "vitest";
import { nativeIdentifiers } from "../../../../contracts/l3/world-native/schema/client.gen";
import { aspects } from "./aspects";
import { ASPECT_KNIGHT_SKINS, GIFT_ARCHER_SKIN } from "./troop-skins";

const { armySkin, realmSkin } = nativeIdentifiers;

it("paints every army skin the contract numbers, the Knights in the order of the Aspects, then the Archer", () => {
  const painted = [...aspects.map(({ id }) => ASPECT_KNIGHT_SKINS[id].skin), GIFT_ARCHER_SKIN.skin];
  expect(painted).toEqual(Object.values(armySkin).toSorted((left, right) => left - right));
  expect(painted).toEqual([
    armySkin.PROWESS_KNIGHT_SKIN,
    armySkin.LUMINARY_KNIGHT_SKIN,
    armySkin.HAVOC_KNIGHT_SKIN,
    armySkin.INSIGHT_KNIGHT_SKIN,
    armySkin.GIFT_ARCHER_SKIN,
  ]);
});

it("numbers Realm and army skins in one list, so an account's skin names one of them", () => {
  const numbers = [...Object.values(realmSkin), ...Object.values(armySkin)];
  expect(new Set(numbers).size).toBe(numbers.length);
});
