import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { reasonLine } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { MID_REALM } from "../research/progression-fixture";
import { researchReason } from "../research/research-reason";
import { firstMissing, readResearchTree } from "../research/research-tree";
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

it.each([
  ["a 360 phone", 348, true],
  ["a 390 phone", 378, true],
  ["a computer", 330, false],
])("says on two lines at most why an upgrade waits, on %s", (_where, width, phone) => {
  giveTestPageAnInterfaceSurface();
  const node = readResearchTree({ ...MID_REALM, essence: 0 }).find(({ row }) => row === research.FIELDS_RESEARCH)!;
  const { orders } = FOUR_FARMS;
  const waiting = { ...orders, fix: () => undefined, perHour: () => 0, removal: { ...orders.removal, asking: false } };
  const card = buildingScreen(
    { ...FOUR_FARMS, node, orders: waiting },
    { look: hudLook("frontier", phone), width, height: 600 },
  );
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  const reason = reasonLine(researchReason(firstMissing(node)!, () => 0));
  const told = linesIn(layout.place(card, 0, 0, width, 600)).filter((line) => line !== "" && reason.includes(line));
  expect(told.join(" ")).toBe(reason);
  expect(told.length).toBeLessThanOrEqual(2);
});
