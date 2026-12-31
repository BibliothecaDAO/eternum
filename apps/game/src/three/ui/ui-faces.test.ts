import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";

import { hudLook } from "./hud-look";
import { KIT_FACES } from "./ui-faces";
import { APP_LOOK } from "./ui-look";

const NEVER_CHOSEN = new Set(["sheet", "play", "danger", "own", "ally", "foe", "news", "pane", "send"]);
const FACES = [...Object.entries(KIT_FACES.surface), ...Object.entries(KIT_FACES.disc)] as const;

it.each([true, false])("uses glass sheets and silk selections over the shared controls (phone %s)", (phone) => {
  const look = hudLook("frontier", phone);
  expect(look.surface.pane.rest.fillTo?.[3]).toBe(0.81);
  expect(look.surface.sheet.chosen.rendered?.tile.face).toBe("silk");
  expect(look.surface.pane.chosen.rendered?.tile.face).toBe("metal");
  expect(look.surface.sheet.rest).toEqual(look.surface.pane.rest);
  expect(look.surface).toEqual({ ...APP_LOOK.surface, sheet: look.surface.sheet, pane: look.surface.pane });
  expect(look.disc).toEqual(APP_LOOK.disc);
  expect(nonEmpty(FACES.flatMap(([, face]) => face.rest.rendered ?? [])).map(({ tile }) => tile.face)).toContain(
    "violet",
  );
});

it.each(FACES)("distinguishes chosen and disabled states of %s", (name, { rest, chosen, off }) => {
  const seen = ({ rendered, fill, border, borderWidth }: typeof rest) => [rendered?.url, fill, border, borderWidth];
  if (!NEVER_CHOSEN.has(name)) expect(seen(chosen)).not.toEqual(seen(rest));
  expect([seen(off), off.letters]).not.toEqual([seen(rest), rest.letters]);
});
