import { column } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const press = () => {};

export const quoteSamples: PartSamples = ({ kit }) => [
  kit.quote({ told: [kit.read("Words said before")], press }),
  kit.quote({ told: [kit.read("Words being answered")], strong: true }),
];

export const speechSamples: PartSamples = ({ kit, width }) => [
  column(
    [
      kit.speech({
        key: "said",
        said: column([kit.read("Words of a player")]),
        answer: kit.button("Say", press),
        press,
      }),
      kit.speech({ key: "lit", said: column([kit.read("Words picked out")]), lit: true, press }),
    ],
    { width },
  ),
];
