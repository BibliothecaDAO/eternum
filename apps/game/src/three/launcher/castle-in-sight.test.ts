import { rankName } from "@bibliothecadao/types";
import { REALM_RANKS } from "@/three/cosmetics/realm-skins";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import { setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";
import { poseFraming } from "./skins-stand";
import { wardrobeStand } from "./wardrobe-stand";
import { words } from "@/ui/design-system/kit/words";

import { placeMeasures } from "@/launcher/place-frame";
import { skinsScreen } from "@/launcher/skins/skins-screen";
import type { SkinAction, SkinsView } from "@/launcher/skins/use-skins-view";

const { castleStand, soldierStands, soldierSize, frame } = wardrobeStand("phone");
const CASTLE = { width: 3.6, height: 6, z: castleStand.at[1] };
const AS_NEAR_AS_IT_COMES = { castleHeight: 0, castleZ: CASTLE.z, keptClear: 300, right: 0 };
const HALF_A_SOLDIER = 0.26 * soldierSize;
const SCREENS: PlaceScreen[] = [
  { width: 360, height: 590, phone: true },
  { width: 360, height: 646, phone: true },
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
];
const pick = () => {};
const card = (id: string) => ({ id, name: id, pictureUrl: "", picked: false, worn: false, pick });
const SIGN_IN: SkinAction = { kind: "sign-in", press: pick };
const DEVICE_LIMIT: SkinAction = {
  kind: "account",
  prompt: {
    line: words.doorway.deviceLimit,
    pending: false,
    error: null,
    actions: [
      { label: words.doorway.removeDevice, href: "/profile#devices" },
      { label: words.tryAgain, press: pick },
    ],
  },
};
const viewWith = (action: SkinAction): SkinsView => ({
  state: "ready",
  section: "castle",
  open: pick,
  name: "Base",
  line: "Classic look",
  cards: ["a", "b", "c", "d", "e", "f"].map((id) => ({ ...card(id), standing: "owned" as const })),
  armySkins: ["g", "h", "i", "j", "k"].map((id) => ({ ...card(id), held: true, inSeal: true })),
  shown: { code: 0, id: "a", aspect: null, rank: 0, soldiers: new Map() },
  ranks: REALM_RANKS.map((key) => ({ key, name: rankName(key), picked: key === 0, pick })),
  action,
});

const castleRows = (camera: PerspectiveCamera, { height }: PlaceScreen) => {
  const half = CASTLE.width / 2;
  const rowOnPage = (x: number, y: number, z: number) => ((1 - new Vector3(x, y, z).project(camera).y) / 2) * height;
  return {
    spire: rowOnPage(0, CASTLE.height, CASTLE.z),
    foot: Math.max(rowOnPage(-half, 0, CASTLE.z + half), rowOnPage(half, 0, CASTLE.z + half)),
  };
};

const castleOver = (action: SkinAction, screen: PlaceScreen) => {
  let panel = 0;
  let right = 0;
  const keepClear = (height: number, width: number) => {
    right = width;
    panel = height;
  };
  const links = { linkWallet: pick, open: pick, keepClear };
  skinsScreen({ view: viewWith(action), purse: null, ways: WAYS, hasLanded: true }, links, screen);
  const pose = poseFraming(
    frame,
    "castle",
    { castleHeight: CASTLE.height, castleZ: CASTLE.z, keptClear: panel, right },
    screen,
  );
  const camera = new PerspectiveCamera(pose.fov, screen.width / screen.height, 0.1, 500);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const { spire, foot } = castleRows(camera, screen);
  const edge = new Vector3(CASTLE.width / 2, 0, CASTLE.z).project(camera);
  expect(((1 + edge.x) / 2) * screen.width).toBeLessThan(screen.width - right);
  return { spire, foot, panelTop: screen.height - panel, height: foot - spire };
};

it.each([...SCREENS, { width: 844, height: 390, phone: true }, { width: 568, height: 320, phone: true }])(
  "keeps the castle whole between the head and the panel at $width by $height",
  (screen) => {
    giveTestPageAnInterfaceSurface();
    const { top, headHeight } = placeMeasures(true);
    for (const action of [SIGN_IN, DEVICE_LIMIT]) {
      const { spire, foot, panelTop } = castleOver(action, screen);
      expect(spire).toBeGreaterThan(top + headHeight);
      expect(foot).toBeLessThan(panelTop);
    }
    expect(castleOver(SIGN_IN, screen).height).toBeGreaterThan(80);
  },
);

it.each(SCREENS)("keeps all three soldiers on a page $width by $height when Skins opens on the army", (screen) => {
  const pose = poseFraming(frame, "army", AS_NEAR_AS_IT_COMES, screen);
  const camera = new PerspectiveCamera(pose.fov, screen.width / screen.height, 0.1, 500);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const across = (x: number, z: number) => new Vector3(x, 0, z).project(camera).x;
  for (const { at } of nonEmpty(soldierStands)) {
    const [x, z] = at;
    expect(across(x - HALF_A_SOLDIER, z)).toBeGreaterThan(-1);
    expect(across(x + HALF_A_SOLDIER, z)).toBeLessThan(1);
  }
});

it.each(SCREENS)("writes how to get each army skin whole inside its own card at $width by $height", (screen) => {
  giveTestPageAnInterfaceSurface();
  const { seal } = words.cosmetics.states;
  const army = ["g", "h", "i", "j", "k"].map((id) => ({ ...card(id), held: false, inSeal: true }));
  const view = { ...viewWith(SIGN_IN), section: "army", armySkins: army } as SkinsView;
  const links = { linkWallet: pick, open: pick, keepClear: pick };
  const drawn = skinsScreen({ view, purse: null, ways: WAYS, hasLanded: true }, links, screen);
  const written = laidOutLines(drawn, screen.width).filter(({ value }) => value === seal);
  expect(written.map(({ lines }) => lines)).toEqual(army.map(() => [seal]));
});

it.each([
  { width: 568, height: 320, phone: true },
  { width: 844, height: 390, phone: true },
])("keeps all wardrobe tabs and the shelf in reach at $width by $height", (screen) => {
  giveTestPageAnInterfaceSurface();
  const links = { linkWallet: pick, open: pick, keepClear: pick };
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  for (const action of [SIGN_IN, DEVICE_LIMIT]) {
    const drawn = skinsScreen({ view: viewWith(action), purse: null, ways: WAYS, hasLanded: true }, links, screen);
    const all = (box: UiPlaced): UiPlaced[] => [box, ...box.children.flatMap(all)];
    const parts = all(layout.place(drawn, 0, 0, screen.width, screen.height));
    const controls = parts.filter(({ node }) => node.element?.attributes?.role === "tab");
    const nav = parts.find(({ node }) => node.element?.attributes?.role === "navigation")!;
    expect(controls).toHaveLength(2 + REALM_RANKS.length);
    const shelf = parts.find(({ node }) => node.element?.attributes?.role === "group")!;
    for (const box of [...controls, shelf]) {
      expect(box.y).toBeGreaterThanOrEqual(placeMeasures(true).headHeight);
      expect(box.y + box.height).toBeLessThan(nav.y);
      expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(
        parts
          .filter(({ node }) => node.kind === "box" && node.scroll && !node.scroll.across)
          .some((parent) => all(parent).includes(box)),
      ).toBe(false);
    }
    for (const tab of controls)
      for (const { node, lines } of all(tab)) if (node.kind === "text") expect(lines).toEqual([node.text]);
  }
});
