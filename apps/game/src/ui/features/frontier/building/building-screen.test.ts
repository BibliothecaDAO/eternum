import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { buildingScreen } from "./building-screen";

const SMALL_PHONE = { width: 348, height: 600 };
const FOUR_FARMS = {
  name: "Farm",
  icon: "farm",
  standing: 4,
  makes: { icon: "wheat", rate: "+1,250/min" },
  node: undefined,
  bane: null,
  orders: {
    sending: false,
    fix: () => ({ icon: "realm", word: "", onFix: () => {} }),
    perHour: () => undefined,
    onResearch: () => {},
    removal: {
      asking: true,
      busy: false,
      refund: { back: 150, storageFull: false },
      ask: () => {},
      keep: () => {},
      remove: () => {},
    },
  },
  onClose: () => {},
} as const satisfies Parameters<typeof buildingScreen>[0];

const linesIn = ({ lines, children }: UiPlaced): string[] => [...lines, ...children.flatMap(linesIn)];

it("writes how many stand in full on a small phone, beside a long rate and the button that confirms", () => {
  giveTestPageAnInterfaceSurface();
  const card = buildingScreen(FOUR_FARMS, { look: hudLook("frontier", true), ...SMALL_PHONE });
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  const drawn = linesIn(layout.place(card, 0, 0, SMALL_PHONE.width, SMALL_PHONE.height));
  expect(drawn).toContain(words.buildingFigures.standing(FOUR_FARMS.standing));
  expect(drawn).toContain(FOUR_FARMS.makes.rate);
});

it("says the store is full when the Labor given back does not all fit", () => {
  giveTestPageAnInterfaceSurface();
  const drawnFor = (storageFull: boolean) => {
    const orders = {
      ...FOUR_FARMS.orders,
      removal: { ...FOUR_FARMS.orders.removal, refund: { back: 10, storageFull } },
    };
    const card = buildingScreen({ ...FOUR_FARMS, orders }, { look: hudLook("frontier", true), ...SMALL_PHONE });
    const layout = new UiLayout(
      () => ({ first: 0, held: null }),
      () => column([]),
    );
    return linesIn(layout.place(card, 0, 0, SMALL_PHONE.width, SMALL_PHONE.height)).join(" ");
  };
  const { refund, refundStorageFull } = words.buildingPanel;
  expect(drawnFor(true)).toContain(`${refund("10")} ${refundStorageFull}`);
  expect(drawnFor(false)).toContain(refund("10"));
  expect(drawnFor(false)).not.toContain(refundStorageFull);
});
