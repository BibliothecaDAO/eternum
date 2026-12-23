import { expect, it } from "vitest";

import { KIT_FACES } from "./ui-faces";

const FACES = Object.entries({ ...KIT_FACES.surface, ...KIT_FACES.disc });

it.each(FACES)("shows at a glance that %s is chosen, and that it is off", (_, { rest, chosen, off }) => {
  const seen = ({ rendered, fill, border, borderWidth }: typeof rest) => [rendered?.url, fill, border, borderWidth];
  expect(seen(chosen)).not.toEqual(seen(rest));
  expect([seen(off), off.letters]).not.toEqual([seen(rest), rest.letters]);
});
