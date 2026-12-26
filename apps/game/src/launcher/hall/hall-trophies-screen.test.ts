import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sizeWithin } from "@/three/ui/ui-layout";
import type { UiBox } from "@/three/ui/ui-node";

import { placeMeasures, roomOnBar } from "../place-frame";
import { DOCKED_CHAT } from "../windows/chat-size";
import { trophySigns } from "./hall-trophies-screen";

const COMPUTER = { width: 1440, height: 900, phone: false };
const PHONE = { width: 390, height: 844, phone: true };

beforeEach(giveTestPageAnInterfaceSurface);

const lowestSignFoot = (screen: typeof COMPUTER): number => {
  const atTheScreensFoot = [screen.width / 2, screen.height] as const;
  const signs = trophySigns(
    null,
    () => ({ sign: atTheScreensFoot, corner: atTheScreensFoot }),
    () => {},
    screen,
    roomOnBar(screen),
  ) as UiBox[];
  return Math.max(...signs.map((sign) => sign.offset![1] + sizeWithin(sign, screen.width).height));
};

it("keeps every trophy's name and count above a computer's chat line", () => {
  const chatTop = COMPUTER.height - placeMeasures(false).foot - DOCKED_CHAT.strip;
  expect(lowestSignFoot(COMPUTER)).toBeLessThan(chatTop);
  expect(lowestSignFoot(COMPUTER)).toBeGreaterThan(chatTop - 20);
});

it("keeps every trophy's name and count above a phone's bar", () => {
  expect(lowestSignFoot(PHONE)).toBe(roomOnBar(PHONE).foot);
});
