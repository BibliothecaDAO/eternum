import { PerspectiveCamera, Scene, Vector3 } from "three";
import { beforeAll, expect, it, vi } from "vitest";

import { rankName } from "@bibliothecadao/types";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { setCameraToPose } from "./camera-pose";
import { poseAbovePanel, standWardrobe } from "./skins";
import { words } from "@/ui/design-system/kit/words";

import { skinsScreen } from "@/launcher/skins/skins-screen";
import type { SkinsView } from "@/launcher/skins/use-skins-view";

beforeAll(giveTestPageAnInterfaceSurface);

const GROUND = 0.4;
const SCREENS = [
  { width: 390, height: 844, phone: true },
  { width: 360, height: 740, phone: true },
  { width: 1440, height: 900, phone: false },
  { width: 1280, height: 720, phone: false },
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
  armySkins: [...Object.values(words.armySkins.knights), words.armySkins.archer].map((name) => ({
    id: name,
    name,
    icon: "knight-t1",
    held: true,
    worn: false,
    picked: false,
    pick: () => {},
  })),
  shown: { id: "a", code: 0, aspect: 1, rank: 0 },
  ranks: ([0, 1, 2, 3] as const).map((rank) => ({
    key: rank,
    name: rankName(rank),
    picked: rank === 0,
    pick: () => {},
  })),
  action: { kind: "note", line: words.cosmetics.connectStarknetWallet },
};

it.each(SCREENS.flatMap((screen) => CASTLES.map((castle) => ({ screen, castle }))))(
  "shows a castle $castle.height high whole between the head and the panel, $screen.width wide",
  ({ screen, castle }) => {
    let panel = 0;
    const keepClear = (height: number) => (panel = height);
    skinsScreen({ view: WARDROBE, purse: null, ways: WAYS }, { linkWallet: vi.fn(), open: vi.fn(), keepClear }, screen);
    expect(panel).toBeGreaterThan(100);
    const pose = poseAbovePanel(castle, GROUND, panel, screen);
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
    expect(front.y).toBeLessThan(screen.height - panel);
    expect(front.y).toBeGreaterThan(screen.height - panel - 60);
    expect(left.x).toBeGreaterThan(0);
    expect(right.x).toBeLessThan(screen.width);
    expect(camera.position.y).toBeGreaterThan(GROUND + 1);
  },
);

it("asks again for a castle whose model did not load the first time", async () => {
  const lost = new Error("the connection dropped");
  const asked = vi.spyOn(gltfLoader, "loadAsync").mockRejectedValue(lost);
  const land = {
    scene: new Scene(),
    stand: () => ({}) as never,
    advance: () => {},
    shown: () => {},
    dispose: () => {},
  };
  const wardrobe = standWardrobe(land, { compile: async () => {} }, () => GROUND);
  const castle = { code: 0, aspect: null, rank: 0 } as const;
  await expect(wardrobe.wear(castle)).rejects.toBe(lost);
  await expect(wardrobe.wear(castle)).rejects.toBe(lost);
  expect(asked).toHaveBeenCalledTimes(2);
  asked.mockRestore();
});
