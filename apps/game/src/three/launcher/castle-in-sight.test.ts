import { rankName } from "@bibliothecadao/types";
import { REALM_RANKS, WARDROBE_SKIN_FAMILIES } from "@/three/cosmetics/realm-skins";
import { stoodAt, areApart } from "@/testing/stood-at";
import { UiView } from "@/three/ui/ui-view";
import { appViewStyle } from "@/three/ui/ui-kit";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import { HOME_ISLES, RACE_ISLES } from "./home-isles";
import { setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";
import { poseFraming } from "./skins-stand";
import { wardrobeStand } from "./wardrobe-stand";
import { words } from "@/ui/design-system/kit/words";

import { placeMeasures, roomOnBar } from "@/launcher/place-frame";
import { skinsScreen } from "@/launcher/skins/skins-screen";
import type { SkinAction, SkinsView } from "@/launcher/skins/use-skins-view";

const { castleStand, soldierStands, soldierSize, frame } = wardrobeStand("phone");
const CASTLE = { width: 3.6, height: 6, z: castleStand.at[1] };
const AS_NEAR_AS_IT_COMES = { castleHeight: 0, castleZ: CASTLE.z, keptClear: 300, leftInset: 0 };
const HALF_A_SOLDIER = 0.26 * soldierSize;
const SCREENS: PlaceScreen[] = [
  { width: 360, height: 590, phone: true },
  { width: 360, height: 646, phone: true },
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
];
const pick = () => {};
const card = (id: string) => ({ id, name: id, pictureUrl: "", picked: id === "f", worn: false, pick });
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
  let leftInset = 0;
  const keepClear = (height: number, width: number) => {
    leftInset = width;
    panel = height;
  };
  const links = { linkWallet: pick, open: pick, keepClear };
  skinsScreen({ view: viewWith(action), purse: null, ways: WAYS, hasLanded: true }, links, screen);
  const pose = poseFraming(
    frame,
    "castle",
    { castleHeight: CASTLE.height, castleZ: CASTLE.z, keptClear: panel, leftInset },
    screen,
  );
  const camera = new PerspectiveCamera(pose.fov, screen.width / screen.height, 0.1, 500);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const { spire, foot } = castleRows(camera, screen);
  const edge = new Vector3(-CASTLE.width / 2, 0, CASTLE.z).project(camera);
  expect(((1 + edge.x) / 2) * screen.width).toBeGreaterThan(leftInset);
  if (leftInset > 0) {
    for (const sight of ["castle", "army"] as const) {
      const pose = poseFraming(
        frame,
        sight,
        { castleHeight: 0, castleZ: CASTLE.z, keptClear: panel, leftInset },
        screen,
      );
      setCameraToPose(camera, pose);
      camera.updateMatrixWorld();
      for (const {
        at: [x, z],
      } of nonEmpty(soldierStands)) {
        const left = new Vector3(x - HALF_A_SOLDIER, 0, z).project(camera);
        const right = new Vector3(x + HALF_A_SOLDIER, soldierSize, z).project(camera);
        expect(((1 + left.x) / 2) * screen.width).toBeGreaterThan(leftInset);
        expect(right.x).toBeLessThan(1);
      }
      const [x, z] = HOME_ISLES.phone.shop;
      const shop = new Vector3(x, 0, z).project(camera);
      expect(((1 - shop.y) / 2) * screen.height).toBeLessThan(roomOnBar(screen).foot);
    }
    const [x, z, radius, half] = RACE_ISLES.phone;
    expect(new Vector3(x - half - radius, 0, z).project(camera).x).toBeGreaterThan(1);
  }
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
  const surface = document.createElement("div");
  Object.assign(surface.style, { width: screen.width + "px", height: screen.height + "px" });
  const view = new UiView(surface, appViewStyle());
  for (const action of [SIGN_IN, DEVICE_LIMIT]) {
    const drawn = skinsScreen({ view: viewWith(action), purse: null, ways: WAYS, hasLanded: true }, links, screen);
    view.show(() => drawn);
    view.advance(1);
    const tabs = [...surface.querySelectorAll<HTMLElement>('[role="tab"]')];
    const nav = stoodAt(surface.querySelector<HTMLElement>('[role="navigation"]')!);
    expect(tabs).toHaveLength(2 + REALM_RANKS.length);
    const shelf = surface.querySelector<HTMLElement>('[data-skin][aria-pressed="true"]')!;
    const controls = [...tabs, shelf];
    const boxes = controls.map(stoodAt);
    for (const box of nonEmpty(boxes)) {
      expect(box.top).toBeGreaterThanOrEqual(placeMeasures(true).headHeight);
      expect(box.foot).toBeLessThan(nav.top);
      expect(nonEmpty(boxes).filter((other) => !areApart(box, other))).toEqual([box]);
    }
    const names = laidOutLines(drawn, screen.width);
    for (const rank of nonEmpty(REALM_RANKS)) {
      expect(names.find(({ value }) => value === rankName(rank))?.lines).toEqual([rankName(rank)]);
    }
  }
  view.dispose();
});

it("separates the wardrobe sections from ranks and gives both rows equal margins on desktop", () => {
  giveTestPageAnInterfaceSurface();
  const screen = { width: 1440, height: 900, phone: false };
  const links = { linkWallet: pick, open: pick, keepClear: pick };
  const surface = document.createElement("div");
  Object.assign(surface.style, { width: "1440px", height: "900px" });
  const view = new UiView(surface, appViewStyle());
  const drawn = skinsScreen({ view: viewWith(SIGN_IN), purse: null, ways: WAYS, hasLanded: true }, links, screen);
  view.show(() => drawn);
  view.advance(1);
  const panel = stoodAt(surface.querySelector<HTMLElement>("[data-skins]")!);
  const rows = [...surface.querySelectorAll<HTMLElement>('[data-skins] [role="tablist"]')].map(stoodAt);
  expect(rows).toHaveLength(2);
  expect(rows[0]!.foot).toBeLessThan(rows[1]!.top);
  for (const row of nonEmpty(rows)) expect(row.left - panel.left).toBeCloseTo(panel.right - row.right);
  view.dispose();
});

it("shows complete castle and army names beside the landscape preview", () => {
  giveTestPageAnInterfaceSurface();
  const screen = { width: 568, height: 320, phone: true };
  const links = { linkWallet: pick, open: pick, keepClear: pick };
  const base = viewWith(SIGN_IN);
  if (base.state !== "ready") throw new Error(base.state);
  const cards = WARDROBE_SKIN_FAMILIES.map(({ name }) => ({ ...card(name), standing: "wallet" as const }));
  const armySkins = [words.armySkins.knight, words.armySkins.archer].map((name) => ({
    ...card(name),
    held: false,
    inSeal: true,
  }));
  for (const section of ["castle", "army"] as const) {
    const view = { ...base, section, cards, armySkins };
    const drawn = skinsScreen({ view, purse: null, ways: WAYS, hasLanded: true }, links, screen);
    const written = laidOutLines(drawn, screen.width);
    for (const name of nonEmpty((section === "castle" ? cards : armySkins).map((skin) => skin.name))) {
      expect(written.find(({ value }) => value === name)?.lines.join(" ")).toEqual(name);
    }
  }
});
