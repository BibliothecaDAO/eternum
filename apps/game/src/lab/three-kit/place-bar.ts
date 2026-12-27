import { iconUrl, placePicture } from "@/ui/design-system/icon-meaning";

import type { FootPlace } from "@/three/ui/ui-kit";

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
  (width: number, before: readonly FootPlace[]): PartSamples =>
  ({ kit }) => [
    kit.placeBar(
      {
        switching: {
          places: [footPlace(SKINS), { ...footPlace(STORE), arrowUrl: iconUrl("chevron-up") }],
          element: { tag: "div", label: "Views" },
        },
        before,
        after: [footPlace(TALK)],
        element: { tag: "div", label: "Ways in a match", attributes: { role: "navigation" } },
      },
      { width, phone: true },
    ),
  ];

const homeBars: PartSamples = (stand) =>
  stand.phone
    ? [
        ...barOn(360, true, null, "Begin")(stand),
        ...barOn(360, true, RACE.href, "Begin now")(stand),
        ...barOn(360, true, STORE.href, "Back", true)(stand),
      ]
    : [...barOn(1024, false, null, "Begin")(stand), ...barOn(1440, false, TALK.href, "Begin now")(stand)];

const matchFeet: PartSamples = (stand) =>
  stand.phone ? [...footOn(360, [footPlace(RACE)])(stand), ...footOn(360, [])(stand)] : [];

export const placeBarSamples: PartSamples = (stand) => ("mode" in stand.look ? matchFeet(stand) : homeBars(stand));

export const stoneBarSamples: PartSamples = ({ kit }) => [
  kit.stoneBar(
    [
      { key: "race", word: RACE.word, iconUrl: RACE.iconUrl, element: { tag: "button", press } },
      { key: "store", word: STORE.word, iconUrl: STORE.iconUrl, chosen: true, badge: { face: "news", word: "3" } },
    ],
    { height: 68 },
  ),
  kit.stoneBar(
    [
      { key: "race", word: RACE.word, chosen: true, element: { tag: "button", press } },
      { key: "talk", word: TALK.word, arrowUrl: iconUrl("chevron-down"), element: { tag: "button", press } },
    ],
    { height: 54 },
  ),
];

export const wordPlateSamples: PartSamples = ({ kit }) => [
  kit.wordPlate({ word: SKINS.word, iconUrl: SKINS.iconUrl, press }),
  kit.wordPlate({ word: TALK.word, iconUrl: TALK.iconUrl, press, size: "narrow", badge: { word: "3" } }),
  kit.wordPlate({ word: STORE.word, iconUrl: STORE.iconUrl, press, size: "narrow", tint: "gold", chosen: true }),
];
