import { placePicture } from "@/three/constants/kit-pictures";
import { iconUrl } from "@/ui/design-system/icon-meaning";

import { row, text } from "@/three/ui/ui-node";
import type { FootPlace } from "@/three/ui/ui-kit";

import type { PartSamples } from "./gallery";

const press = () => {};
const SKINS = { word: "Dress", iconUrl: placePicture("skins"), href: "/looks" };
const RACE = { word: "Racing", iconUrl: placePicture("season"), href: "/race" };
const STORE = { word: "Goods", iconUrl: placePicture("shop"), href: "/store", news: "Fresh" };
const TALK = { word: "Speak", iconUrl: placePicture("chat"), href: "/talk", count: 3 };

const SHUT = "Not begun";

const litOn = (chosen: string | null, door: typeof SKINS) => ({ ...door, isOpen: door.href === chosen });

const barOn =
  (width: number, phone: boolean, chosen: string | null, word: string | null): PartSamples =>
  ({ kit }) => [
    kit.placeBar(
      {
        label: "Ways out",
        play: word === null ? null : { word, press, disabled: word === SHUT },
        before: [litOn(chosen, SKINS), litOn(chosen, RACE)],
        after: [litOn(chosen, STORE), litOn(chosen, TALK)],
        open: press,
      },
      { width, phone },
    ),
  ];

const footPlace = ({ word, iconUrl, count }: { word: string; iconUrl: string; count?: number }): FootPlace => ({
  key: word,
  word,
  iconUrl,
  count: count === undefined ? undefined : { word: String(count) },
  chosen: word === SKINS.word,
  spoken: word,
  press,
  attributes: {},
});

const footOn =
  (width: number, phone: boolean, before: readonly FootPlace[]): PartSamples =>
  ({ kit, look }) => [
    kit.placeBar(
      {
        switching: {
          places: [footPlace(SKINS), { ...footPlace(STORE), arrowUrl: iconUrl("chevron-up") }],
          element: { tag: "div", label: "Views" },
        },
        before,
        after: [footPlace(TALK)],
        held: phone
          ? null
          : () =>
              row(
                ["One", "Two", "Three"].map((word) => text(word, look.type.strong, look.tone.ink)),
                { gap: 16, pad: [0, 12, 0, 12] },
              ),
        element: { tag: "div", label: "Ways in a match", attributes: { role: "navigation" } },
      },
      { width, phone },
    ),
  ];

const homeBars: PartSamples = (stand) =>
  stand.phone
    ? [
        ...barOn(360, true, null, "Begin")(stand),
        ...barOn(360, true, RACE.href, "Begin now")(stand),
        ...barOn(360, true, null, SHUT)(stand),
        ...barOn(360, true, null, null)(stand),
      ]
    : [...barOn(1024, false, null, "Begin")(stand), ...barOn(1440, false, TALK.href, "Begin now")(stand)];

const matchFeet: PartSamples = (stand) =>
  stand.phone
    ? [...footOn(360, true, [footPlace(RACE)])(stand), ...footOn(360, true, [])(stand)]
    : footOn(1024, false, [footPlace(RACE)])(stand);

export const placeBarSamples: PartSamples = (stand) =>
  stand.look.surface.placeDoor ? homeBars(stand) : matchFeet(stand);

export const wordPlateSamples: PartSamples = ({ kit }) => [
  kit.wordPlate({ word: SKINS.word, iconUrl: SKINS.iconUrl, press }),
  kit.wordPlate({ word: TALK.word, iconUrl: TALK.iconUrl, press, size: "narrow", badge: { word: "3" } }),
  kit.wordPlate({ word: STORE.word, iconUrl: STORE.iconUrl, press, size: "narrow", tint: "gold", chosen: true }),
];
