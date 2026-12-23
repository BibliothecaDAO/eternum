import { orders } from "@bibliothecadao/types";

import { orderSign, placePicture } from "@/three/constants/kit-pictures";
import { orderMeaning } from "@/ui/design-system/icon-meaning";

import type { PartSamples } from "./gallery";

const press = () => {};
const SKINS = { word: "Dress", iconUrl: placePicture("skins"), href: "/looks" };
const RACE = { word: "Standing", iconUrl: placePicture("season"), href: "/race", line: "727th" };
const STORE = { word: "Goods", iconUrl: placePicture("shop"), href: "/store" };
const TALK = { word: "Speak", iconUrl: placePicture("chat"), href: "/talk", count: 3 };
const signUrl = orderSign(orderMeaning(orders[0]!.orderId));

const barOn =
  (width: number, phone: boolean, chosen: string | null, word: string): PartSamples =>
  ({ kit }) => [
    kit.placeBar(
      {
        label: "Ways out",
        play: { word, press, signUrl },
        before: [SKINS, RACE],
        after: [STORE, TALK],
        chosen,
        open: press,
      },
      { width, phone },
    ),
  ];

export const placeBarSamples: PartSamples = (stand) =>
  stand.phone
    ? [...barOn(360, true, null, "Begin")(stand), ...barOn(360, true, RACE.href, "Begin now")(stand)]
    : [...barOn(1024, false, null, "Begin")(stand), ...barOn(1440, false, TALK.href, "Begin now")(stand)];
