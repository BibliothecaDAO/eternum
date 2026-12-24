import { gloryTiers } from "@bibliothecadao/types";

import { TONE } from "@/three/ui/ui-kit";
import { row } from "@/three/ui/ui-node";

import type { PartSamples } from "./gallery";

const SIZES = ["small", "regular", "large"] as const;
const LONG_NAME = "Aldric of the northern shore and its islands";
const press = () => {};

export const nameSamples: PartSamples = ({ kit, iconUrl, pictureUrl }) => [
  ...["Aldric", LONG_NAME].map((name) => kit.name({ name, room: 150, most: 24, tint: TONE.ink })),
  ...SIZES.map((size) => kit.name({ size, name: "Aldric", portraitUrl: pictureUrl, tint: "gold" })),
  kit.name({ name: "You", own: true, portraitUrl: pictureUrl, tint: "accent", press }),
  kit.name({ name: "Aldric", portraitUrl: null, seal: { iconUrl, label: "Seal" }, crest: { iconUrl, name: "Power" } }),
  kit.name({ name: "Aldric", crest: { iconUrl, name: "Power", wordless: true } }),
  ...gloryTiers.map(({ id }) => kit.name({ name: "Aldric", portraitUrl: pictureUrl, glory: id })),
  kit.name({ name: "Temtinos", size: "place", tint: "gold", glory: "gold" }),
  kit.name({ name: "Aldric", size: "large", glory: "gold" }),
  row([kit.name({ name: LONG_NAME, portraitUrl: pictureUrl, glory: "legend" })], { width: 180 }),
  ...gloryTiers.map(({ id }) =>
    row([kit.name({ name: LONG_NAME, portraitUrl: pictureUrl, glory: id })], { width: 165 }),
  ),
  kit.name({ name: "", portraitUrl: null, state: "waiting", stateLabel: "Waiting" }),
  ...["Aldric", LONG_NAME].flatMap((name) =>
    [true, false].map((phone) =>
      kit.name({
        name,
        line: "Hall",
        portraitUrl: pictureUrl,
        tier: "legend",
        plate: { width: phone ? 164 : 250, phone },
        href: "/",
        press,
      }),
    ),
  ),
  ...[true, false].map((phone) =>
    kit.name({
      name: "Harbour",
      spoken: "Leave",
      arrowUrl: iconUrl,
      plate: { width: phone ? 164 : 250, phone },
      href: "/",
      press,
    }),
  ),
  ...[undefined, ...gloryTiers.map(({ id }) => id)].map((tier) =>
    kit.name({
      name: "Aldric",
      line: "Hall",
      portraitUrl: pictureUrl,
      tier,
      plate: { width: 250, phone: false },
      href: "/",
      press,
    }),
  ),
  kit.name({ name: "?", portraitUrl: null, state: "unavailable", stateLabel: "Missing" }),
];
