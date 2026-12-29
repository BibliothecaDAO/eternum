import { placePicture } from "@/ui/design-system/icon-meaning";

import type { PartSamples } from "./gallery";

const press = () => {};
const SKINS = { word: "Dress", iconUrl: placePicture("skins"), href: "/looks" };
const RACE = { word: "Racing", iconUrl: placePicture("season"), href: "/race" };
const STORE = { word: "Goods", iconUrl: placePicture("shop"), href: "/store", news: "Fresh" };
const TALK = { word: "Speak", iconUrl: placePicture("chat"), href: "/talk", count: 3 };

const litOn = (chosen: string | null, door: typeof SKINS) => ({ ...door, isOpen: door.href === chosen });

const barOn =
  (width: number, phone: boolean, chosen: string | null, word: string, leadsBack = false): PartSamples =>
  ({ kit }) => [
    kit.placeBar(
      {
        label: "Ways out",
        middle: { word, press, leadsBack },
        before: [litOn(chosen, SKINS), litOn(chosen, RACE)],
        after: [litOn(chosen, STORE), litOn(chosen, TALK)],
        open: press,
      },
      { width, phone },
    ),
  ];

export const placeBarSamples: PartSamples = (stand) =>
  stand.phone
    ? [
        ...barOn(360, true, null, "Begin")(stand),
        ...barOn(360, true, RACE.href, "Begin now")(stand),
        ...barOn(360, true, STORE.href, "Back", true)(stand),
      ]
    : [...barOn(1024, false, null, "Begin")(stand), ...barOn(1440, false, TALK.href, "Begin now")(stand)];
