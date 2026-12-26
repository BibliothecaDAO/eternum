import { gloryTiers } from "@bibliothecadao/types";

import { TONE } from "@/three/ui/ui-kit";
import { row } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import type { PartSamples } from "./gallery";

const SIZES = ["small", "regular", "large"] as const;
const LONG_NAME = "Aldric of the northern shore and its islands";
const press = () => {};

export const nameSamples: PartSamples = ({ kit, iconUrl, pictureUrl }) => [
  ...["Aldric", LONG_NAME].map((name) => kit.name({ name, room: 150, most: 24, tint: TONE.ink })),
  ...SIZES.map((size) => kit.name({ size, name: "Aldric", portraitUrl: pictureUrl, tint: "gold" })),
  kit.name({ name: "You", own: true, portraitUrl: pictureUrl, tint: "accent", press }),
  kit.name({
    name: "Aldric",
    portraitUrl: null,
    seal: { iconUrl, label: words.cosmetics.states.seal },
    crest: { iconUrl, name: "Power" },
  }),
  kit.name({ name: "Aldric", crest: { iconUrl, name: "Power", wordless: true } }),
  kit.name({ name: "Temtinos", size: "place", tint: "gold" }),
  row([kit.name({ name: LONG_NAME, portraitUrl: pictureUrl })], { width: 180 }),
  kit.name({ name: "", portraitUrl: null, state: "waiting", stateLabel: "Waiting" }),
  ...["Aldric", LONG_NAME].flatMap((name) =>
    [true, false].map((phone) =>
      kit.name({
        name,
        line: "Hall",
        portraitUrl: pictureUrl,
        tier: "legend",
        plate: { most: phone ? 200 : 600, phone },
        href: "/",
        press,
      }),
    ),
  ),
  ...[undefined, ...gloryTiers.map(({ id }) => id)].map((tier) =>
    kit.name({
      name: "Aldric",
      line: "Hall",
      portraitUrl: pictureUrl,
      tier,
      plate: { most: 268, phone: false },
      href: "/",
      press,
    }),
  ),
  ...[true, false].flatMap((phone) =>
    [{ word: "3 of 10 steps", ink: TONE.gold }, null].map((under) =>
      kit.name({ key: `over-thing-${phone}-${under === null}`, name: "Veil", overThing: { phone }, under, press }),
    ),
  ),
  kit.name({ name: "?", portraitUrl: null, state: "unavailable", stateLabel: "Missing" }),
];
