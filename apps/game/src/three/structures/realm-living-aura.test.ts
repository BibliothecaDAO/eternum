import brandPalette from "@/brand/palette.json";
import { ASPECT_HEX } from "@/tokens";
import { aspects, type AspectId } from "@bibliothecadao/types";
import { Color, InstancedMesh, BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial } from "three";
import { afterEach, expect, it, vi } from "vitest";
import type NodeFrame from "three/src/nodes/core/NodeFrame.js";
import type { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";
import { positionGeometry, positionLocal, time } from "three/tsl";
import { mapAnimationTime, advanceGameEnd, resetGameEnd } from "../effects/endgame/state";
import { RealmLivingAura } from "./realm-living-aura";
import { createInstancedMesh } from "../utils/create-instanced-mesh";

afterEach(() => resetGameEnd());

const EXPECTED_PRIMARY = {
  1: ASPECT_HEX[1],
  2: ASPECT_HEX[2],
  3: brandPalette.aspects.havoc.heart,
  4: ASPECT_HEX[4],
} as const satisfies Record<AspectId, string>;

function countTriangles(mesh: Mesh): number {
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : mesh.geometry.getAttribute("position").count;
  return count / 3;
}

it("freezes both aura shader outputs at game end and resumes in the same game, a new game and the lab", () => {
  const source = new Group();
  source.userData.wonderAspect = aspects[0].id;
  source.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
  const aura = new RealmLivingAura(source);
  const material = aura.mesh.material as MeshBasicNodeMaterial;
  for (const output of [material.positionNode, material.opacityNode]) {
    const clocks = new Set<unknown>();
    output!.traverse((node) => {
      if (node === time || node === mapAnimationTime) clocks.add(node);
    });
    expect([...clocks]).toEqual([mapAnimationTime]);
  }
  const frame = (seconds: number) => {
    mapAnimationTime.update({ time: seconds } as NodeFrame);
    return mapAnimationTime.value;
  };
  advanceGameEnd(13, false, 0.1);
  expect(frame(12)).toBe(12);
  advanceGameEnd(13, true, 9);
  expect(frame(20)).toBe(12);
  expect(frame(21)).toBe(12);
  advanceGameEnd(13, false, 0.1);
  expect(frame(22)).toBe(22);
  advanceGameEnd(13, true, 9);
  expect(frame(23)).toBe(22);
  advanceGameEnd(14, false, 0.1);
  expect(frame(24)).toBe(24);
  advanceGameEnd(14, true, 9);
  expect(frame(25)).toBe(24);
  resetGameEnd();
  expect(frame(26)).toBe(26);
  expect(frame(27)).toBe(27);
  aura.dispose();
});

it("builds bespoke bounded-budget 3-layer VFX per Aspect using catalog palette colors and shares placement through slot reuse", () => {
  const source = new Group();
  const crown = new Mesh(new BoxGeometry(1, 3, 1), new MeshBasicMaterial());
  crown.position.y = 1.5;
  source.add(crown);
  const placement = createInstancedMesh(crown.geometry, crown.material, 8);

  const signatures = new Set<string>();
  const instancedCacheKeys = new Set<string>();
  for (const { id: aspect } of aspects) {
    source.userData.wonderAspect = aspect;
    const aura = new RealmLivingAura(source, placement);
    const localAura = new RealmLivingAura(source);
    const instancedKey = (aura.mesh.material as MeshBasicNodeMaterial).customProgramCacheKey();
    const localKey = (localAura.mesh.material as MeshBasicNodeMaterial).customProgramCacheKey();
    expect(instancedKey).not.toBe(localKey);
    instancedCacheKeys.add(instancedKey);
    localAura.dispose();
    expect(aura.aspect).toBe(aspect);
    expect(aura.allMeshes.length).toBe(aspect === 3 ? 2 : 1);
    const totalTris = aura.allMeshes.reduce((sum, mesh) => sum + countTriangles(mesh), 0);
    expect(totalTris).toBeGreaterThan(150);
    expect(totalTris).toBeLessThanOrEqual(1400);
    signatures.add(`${aspect}:${countTriangles(aura.mesh)}:${aura.allMeshes.length}`);
    const colors = aura.mesh.geometry.getAttribute("auraColor");
    const target = new Color(EXPECTED_PRIMARY[aspect]);
    let matchedPrimary = false;
    for (let i = 0; i < colors.count; i++) {
      if (
        Math.abs(colors.getX(i) - target.r) < 1e-3 &&
        Math.abs(colors.getY(i) - target.g) < 1e-3 &&
        Math.abs(colors.getZ(i) - target.b) < 1e-3
      ) {
        matchedPrimary = true;
        break;
      }
    }
    expect(matchedPrimary).toBe(true);
    for (const mesh of aura.allMeshes) {
      expect((mesh as InstancedMesh).instanceMatrix).toBe(placement.instanceMatrix);
      const positions = mesh.geometry.getAttribute("position");
      expect(Array.from(positions.array).every(Number.isFinite)).toBe(true);
      const mat = mesh.material as MeshBasicNodeMaterial | MeshStandardNodeMaterial;
      let usesGeometry = false;
      let usesLocal = false;
      mat.positionNode!.traverse((node) => {
        if (node === positionGeometry) usesGeometry = true;
        if (node === positionLocal) usesLocal = true;
      });
      expect(usesGeometry).toBe(true);
      expect(usesLocal).toBe(false);
    }
    placement.setMatrixAt(2, new Matrix4().makeTranslation(9, 2, 5));
    placement.count = 3;
    aura.setEntityAt(2, 1003);
    aura.syncCount();
    const phases = aura.mesh.geometry.getAttribute("wonderPhase");
    const firstPhase = phases.getX(2);
    aura.setEntityAt(2, 1004);
    expect(phases.getX(2)).not.toBe(firstPhase);
    for (const mesh of aura.allMeshes) expect((mesh as InstancedMesh).count).toBe(3);
    placement.count = 0;
    aura.syncCount();
    for (const mesh of aura.allMeshes) expect((mesh as InstancedMesh).count).toBe(0);
    const dispose = vi.spyOn(aura.mesh.geometry, "dispose");
    aura.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  }
  expect(signatures.size).toBe(aspects.length);
  expect(instancedCacheKeys.size).toBe(aspects.length);

  placement.dispose();
  crown.geometry.dispose();
  crown.material.dispose();
});

it("resolves wonderAspect through a realm-view wrapper group and throws when missing", () => {
  const wrapper = new Group();
  const inner = new Group();
  inner.userData.wonderAspect = 3;
  inner.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial()));
  wrapper.add(inner);

  const havocAura = new RealmLivingAura(wrapper);
  expect(havocAura.aspect).toBe(3);
  expect(havocAura.accentMesh).toBeDefined();
  havocAura.dispose();

  expect(() => new RealmLivingAura(new Group())).toThrow(/wonderAspect/);
});
