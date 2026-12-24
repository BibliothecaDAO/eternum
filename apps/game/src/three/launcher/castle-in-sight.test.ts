import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";
import { setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";
import { poseAbovePanel } from "./skins-stand";
import { words } from "@/ui/design-system/kit/words";

import { placeMeasures } from "@/launcher/place-frame";
import { skinsScreen } from "@/launcher/skins/skins-screen";
import type { SkinAction, SkinsView } from "@/launcher/skins/use-skins-view";

const GROUND = 0.4;
const CASTLE = { width: 3.6, height: 3.2 };
const SCREENS: PlaceScreen[] = [
  { width: 360, height: 590, phone: true },
  { width: 360, height: 646, phone: true },
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
];
const pick = () => {};
const card = (id: string) => ({ id, name: id, icon: "chevron-down" as const, picked: false, worn: false, pick });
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
  name: "Base",
  line: "Classic look",
  cards: ["a", "b", "c", "d", "e", "f"].map((id) => ({ ...card(id), standing: "owned" as const })),
  armySkins: ["g", "h", "i", "j", "k"].map((id) => ({ ...card(id), held: true })),
  shown: { code: 0, id: "a", aspect: null, rank: 0 },
  ranks: [0, 1, 2, 3].map((key) => ({ key, name: String(key), picked: key === 0, pick })),
  action,
});

const castleRows = (camera: PerspectiveCamera, { height }: PlaceScreen) => {
  const half = CASTLE.width / 2;
  const rowOnPage = (x: number, y: number, z: number) => ((1 - new Vector3(x, y, z).project(camera).y) / 2) * height;
  return {
    spire: rowOnPage(0, GROUND + CASTLE.height, 0),
    foot: Math.max(rowOnPage(-half, GROUND, half), rowOnPage(half, GROUND, half)),
  };
};

const castleOver = (action: SkinAction, screen: PlaceScreen) => {
  let panel = 0;
  const keepClear = (height: number) => {
    panel = height;
  };
  const links = { linkWallet: pick, open: pick, keepClear };
  skinsScreen({ view: viewWith(action), purse: null, ways: WAYS }, links, screen);
  const pose = poseAbovePanel(CASTLE, GROUND, panel, screen);
  const camera = new PerspectiveCamera(pose.fov, screen.width / screen.height, 0.1, 500);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  const { spire, foot } = castleRows(camera, screen);
  return { spire, foot, panelTop: screen.height - panel, height: foot - spire };
};

it.each(SCREENS)("keeps the castle whole between the head and the panel at $width by $height", (screen) => {
  giveTestPageAnInterfaceSurface();
  const { top, headHeight } = placeMeasures(true);
  for (const action of [SIGN_IN, DEVICE_LIMIT]) {
    const { spire, foot, panelTop } = castleOver(action, screen);
    expect(spire).toBeGreaterThan(top + headHeight);
    expect(foot).toBeLessThan(panelTop);
  }
  expect(castleOver(SIGN_IN, screen).height).toBeGreaterThan(80);
});
