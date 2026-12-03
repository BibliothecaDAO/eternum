import { Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { TroopTier, TroopType } from "@bibliothecadao/types";

import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { gltfLoader } from "@/three/utils/utils";

import { STUDIO_PLACES } from "./fixture";
import { StudioStage, type StudioContext } from "./stage";
import { STUDIO_TAKES } from "./takes";

const { beastsMade, placed, ModelStub } = await vi.hoisted(async () => {
  const { Group } = await import("three");
  class ModelStub {
    readonly group = new Group();
    constructor() {
      return new Proxy(this, {
        get: (target, key) =>
          key in target || key === "then"
            ? target[key as keyof ModelStub]
            : ((target as Record<PropertyKey, unknown>)[key] = vi.fn()),
      });
    }
    static standalone() {
      return new ModelStub();
    }
  }
  return {
    ModelStub,
    placed: new Set<number>(),
    beastsMade: [] as {
      placedAt?: { x: number; z: number };
      playAction: ReturnType<typeof vi.fn>;
      fall: ReturnType<typeof vi.fn>;
    }[],
  };
});

vi.mock("@/three/structures/settlement-model", () => ({ SettlementModel: ModelStub }));
vi.mock("@/three/structures/hyperstructure-model", () => ({ HyperstructureModel: ModelStub }));
vi.mock("@/three/structures/order-standard", () => ({ OrderStandard: ModelStub }));
vi.mock("@/three/scenes/hexception-models", () => ({
  prepareBuildingModel: (scene: Group) => scene,
  disposeBuildingModel: vi.fn(),
}));
vi.mock("./armies", () => ({
  StudioArmies: class {
    prepare = vi.fn(async () => {});
    whenReady = vi.fn(async () => {});
    place = vi.fn(({ entityId }: { entityId: number }) => placed.add(entityId));
    withdraw = vi.fn((entityId: number) => placed.delete(entityId));
    update = vi.fn();
    march = vi.fn();
    clearFallen = vi.fn();
    dispose = vi.fn();
    roster = () => ({
      getArmy: (entityId: number) =>
        placed.has(entityId) ? { category: TroopType.Knight, tier: TroopTier.T1 } : undefined,
      combatFighter: () => ({
        timing: {
          reach: "melee" as const,
          strikes: [{ clip: "attack", blowAt: 0.3, seconds: 0.8 }],
          hitSeconds: 0.4,
          fallLiesAt: 1,
        },
        strike: vi.fn(),
        flinch: vi.fn(),
        fall: vi.fn(),
      }),
    });
  },
}));
vi.mock("@/three/structures/rigged-beasts", async (importOriginal) => {
  const { Group } = await import("three");
  return {
    ...(await importOriginal<object>()),
    disposeRiggedTemplate: vi.fn(),
    RiggedBeastActor: class {
      readonly root = new Group();
      readonly reachByLook = "melee";
      readonly fightTiming = {
        strikes: [{ clip: "attack", blowAt: 0.3, seconds: 0.8 }],
        hitSeconds: 0.4,
        fallLiesAt: 1,
      };
      placedAt?: { x: number; z: number };
      readonly playAction = vi.fn();
      readonly fall = vi.fn();
      readonly update = vi.fn();
      readonly dispose = vi.fn();
      constructor() {
        beastsMade.push(this);
      }
      setPlacement(position: { x: number; z: number }) {
        this.placedAt = { x: position.x, z: position.z };
      }
    },
  };
});

const FRAME = 1 / 60;

function studioContext(): StudioContext {
  const terrain = {
    preparePageAsync: vi.fn(async () => ({})),
    prepareFogMaskAsync: vi.fn(async () => null),
    present: vi.fn(),
    refreshPropOccupancy: vi.fn(),
    cancelShroudReveals: vi.fn(),
    queueShroudReveal: vi.fn(),
    whenShroudRevealed: vi.fn(),
    sampleSurface: () => ({ height: 0 }),
    sampleHeight: () => 0,
  };
  return {
    scene: new Scene(),
    terrain: terrain as never,
    camera: new PerspectiveCamera(),
    controls: { target: new Vector3(), enabled: true },
    compile: vi.fn(async () => {}),
  };
}

it("stands a beast on each beast pair's defender hex as the set is prepared, and fights it in the battle take", async () => {
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async () => ({ scene: new Group() }) as never);
  const stage = new StudioStage((trigger, args) => stage.trigger(trigger as never, args));
  await stage.prepare(studioContext());
  beastsMade.length = 0;
  stage.reset(STUDIO_TAKES.battle.cast);

  const beastHexes = [1, 3].map((pair) => STUDIO_PLACES.battleLine[pair]!.defender);
  expect(beastsMade.map(({ placedAt }) => [Math.round(placedAt!.x * 100), Math.round(placedAt!.z * 100)])).toEqual(
    beastHexes.map(({ col, row }) => {
      const { x, z } = terrainHexToWorld(col, row);
      return [Math.round(x * 100), Math.round(z * 100)];
    }),
  );
  expect([...placed]).not.toContain(4);
  expect([...placed]).not.toContain(8);

  let ended = false;
  void stage.play(STUDIO_TAKES.battle.path(stage.places())).then(() => (ended = true));
  for (let frame = 0; frame < 60 * 120 && !ended; frame += 1) {
    stage.update(FRAME);
    await Promise.resolve();
  }
  for (let elapsed = 0; elapsed < 4; elapsed += FRAME) stage.update(FRAME);

  const [wyvern, cyclops] = beastsMade;
  expect(wyvern!.playAction).toHaveBeenCalledWith("attack", expect.objectContaining({ forceRestart: true }));
  expect(wyvern!.fall).not.toHaveBeenCalled();
  expect(cyclops!.fall).toHaveBeenCalled();
});
