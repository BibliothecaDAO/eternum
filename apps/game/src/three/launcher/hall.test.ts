import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import type { MeshStandardNodeMaterial } from "three/webgpu";
import { expect, it, vi } from "vitest";

import { TROPHY_PLACES } from "@/launcher/hall/hall-record";
import { gltfLoader } from "@/three/utils/gltf-loader";

import { greatHall, type HallShown } from "./hall";

const GATE = { target: [0, 0, 0], distance: 5, tilt: 10, turn: 0, fov: 40 } as const;

const EARNED: HallShown = {
  metals: Object.fromEntries(TROPHY_PLACES.map((place) => [place, "gold"])) as HallShown["metals"],
  news: TROPHY_PLACES.slice(0, 1),
  seasons: { played: [1], hasRank: true, hasGlory: true },
  colour: "#b3202c",
  signUrl: null,
};

const raisedHall = async ({ asked }: { asked: "never" | "before it stands" | "once it stands" }) => {
  const hall = greatHall(true, { before: GATE, threshold: GATE });
  const land = new Group();
  const seen: string[] = [];
  if (asked === "before it stands") hall.show(EARNED);
  await hall.stop.dress!({
    add: (object: Object3D) => land.add(object),
    each: () => undefined,
    overAll: () => undefined,
    breathe: () => Promise.resolve(),
  } as unknown as Parameters<NonNullable<typeof hall.stop.dress>>[0]);
  if (asked === "once it stands") hall.show(EARNED);
  land.traverseVisible((part) => {
    seen.push(part.name || part.type);
    if (!(part instanceof Mesh)) return;
    const { colorNode } = part.material as MeshStandardNodeMaterial;
    colorNode?.traverse((node) => {
      const { value } = node as unknown as { value?: unknown };
      if (value instanceof Color) seen.push(value.getHexString());
    });
  });
  return seen;
};

it("shows what the player earned when they walk in before the Hall is raised, as when it already stands", async () => {
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    return { scene, animations: [] } as never;
  });
  const [bare, early, late] = await Promise.all([
    raisedHall({ asked: "never" }),
    raisedHall({ asked: "before it stands" }),
    raisedHall({ asked: "once it stands" }),
  ]);
  expect(late).not.toEqual(bare);
  expect(early).toEqual(late);
});
