import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, expect, it } from "vitest";

import { rankName } from "@bibliothecadao/types";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { setCameraToPose } from "@/three/launcher/camera-walk";
import { poseAbovePanel, SKINS_PANEL_ON_PHONE } from "@/three/launcher/skins";
import { heightWithin } from "@/three/ui/ui-layout";
import type { UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { skinsScreen } from "./skins-screen";
import type { SkinsView } from "./use-skins-view";

beforeAll(giveTestPageAnInterfaceSurface);

const GROUND = 0.4;
const PHONES = [
  { width: 390, height: 844, phone: true },
  { width: 360, height: 740, phone: true },
];
const CASTLES = [
  { height: 1.6, width: 3.4 },
  { height: 3, width: 4.4 },
  { height: 6.4, width: 4.8 },
];

const WARDROBE: SkinsView = {
  state: "ready",
  name: "Golden Devcon",
  line: "Any Realm",
  cards: ["a", "b", "c", "d", "e", "f"].map((id) => ({
    id,
    name: "Golden Devcon",
    icon: "realm",
    standing: "wallet",
    worn: false,
    picked: id === "a",
    pick: () => {},
  })),
  shown: { id: "a", code: 0, aspect: 1, rank: 0 },
  ranks: ([0, 1, 2, 3] as const).map((rank) => ({
    key: String(rank),
    name: rankName(rank),
    picked: rank === 0,
    pick: () => {},
  })),
  action: { kind: "note", line: words.cosmetics.connectStarknetWallet },
};

it("keeps for the panel the height it is drawn at on a phone", () => {
  for (const screen of PHONES) {
    const [panel] = skinsScreen(WARDROBE, { linkWallet: () => {}, open: () => {} }, screen).children as UiBox[];
    const height = heightWithin(panel!, screen.width - 20);
    expect(height).toBeLessThanOrEqual(SKINS_PANEL_ON_PHONE);
    expect(height).toBeGreaterThan(SKINS_PANEL_ON_PHONE - 40);
  }
});

it.each(PHONES.flatMap((screen) => CASTLES.map((castle) => ({ screen, castle }))))(
  "shows a castle $castle.height high whole between the head and the panel, $screen.width wide",
  ({ screen, castle }) => {
    const pose = poseAbovePanel(castle, GROUND, screen);
    const camera = new PerspectiveCamera(pose.fov, screen.width / screen.height, 0.1, 200);
    setCameraToPose(camera, pose);
    camera.updateMatrixWorld();
    const drawnAt = (x: number, y: number, z: number) => {
      const seen = new Vector3(x, y, z).project(camera);
      return { x: ((seen.x + 1) / 2) * screen.width, y: ((1 - seen.y) / 2) * screen.height };
    };
    const top = drawnAt(0, GROUND + castle.height, 0);
    const front = drawnAt(0, GROUND, castle.width / 2);
    const [left, right] = [drawnAt(-castle.width / 2, GROUND, 0), drawnAt(castle.width / 2, GROUND, 0)];
    expect(top.y).toBeGreaterThan(60);
    expect(front.y).toBeLessThan(screen.height - SKINS_PANEL_ON_PHONE);
    expect(front.y).toBeGreaterThan(screen.height - SKINS_PANEL_ON_PHONE - 60);
    expect(left.x).toBeGreaterThan(0);
    expect(right.x).toBeLessThan(screen.width);
    expect(camera.position.y).toBeGreaterThan(GROUND + 1);
  },
);
