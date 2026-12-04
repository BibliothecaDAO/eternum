import { Box3, BufferGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, Triangle, Vector2, Vector3 } from "three";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aspects, orders } from "@bibliothecadao/types";
import { settlementModelKind } from "../constants/scene-constants";
import InstancedModel from "../managers/instanced-model";
import { CAMP_KIT_PATHS, isCampKitPath, resolveProceduralCampKit } from "./camp-kit";
import { setCampWind } from "./camp-materials";
import { FRONTIER_CAMP_MODEL_PATH, SUPPLY_POST_MODEL_PATH, frontierSiteComposition } from "./frontier-beast";
import { isProceduralModelPath, resolveProceduralModel } from "./procedural-model-resolver";
import { resolveRealmBannerRow } from "./settlement-appearance";
import { SettlementModel } from "./settlement-model";
import { StructureType } from "@bibliothecadao/types";

vi.mock("../utils/contact-shadow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/contact-shadow")>()),
  getContactShadowResources: () => ({ geometry: new PlaneGeometry(1, 1), material: new MeshBasicMaterial() }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const HEX_APOTHEM = Math.sqrt(3) / 2;

function countTriangles(geometry: BufferGeometry): number {
  return geometry.index ? geometry.index.count / 3 : geometry.getAttribute("position").count / 3;
}

function measureLowHorizontalArea(geometry: BufferGeometry, maxY: number): number {
  const pos = geometry.getAttribute("position");
  const index = geometry.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const normal = new Vector3();
  const tri = new Triangle();
  let area = 0;
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    if (a.y <= maxY && b.y <= maxY && c.y <= maxY) {
      tri.set(a, b, c);
      tri.getNormal(normal);
      if (Math.abs(normal.y) > 0.85) {
        area += tri.getArea();
      }
    }
  }
  return area;
}

function findVector2Uniforms(root: unknown): Array<{ value: Vector2 }> {
  const found: Array<{ value: Vector2 }> = [];
  const seen = new Set<object>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    const candidate = node as { isUniformNode?: boolean; value?: unknown };
    if (candidate.isUniformNode && candidate.value instanceof Vector2) {
      found.push({ value: candidate.value });
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else walk(value);
    }
  };
  walk(root);
  return found;
}

describe("procedural camp pair kits", () => {
  it("resolves occupied and freed camp paths and rejects unknown paths", () => {
    expect(FRONTIER_CAMP_MODEL_PATH).toBe(CAMP_KIT_PATHS.occupied);
    expect(SUPPLY_POST_MODEL_PATH).toBe(CAMP_KIT_PATHS.freed);
    expect(settlementModelKind(SUPPLY_POST_MODEL_PATH)).toBe("realm");

    for (const path of Object.values(CAMP_KIT_PATHS)) {
      expect(isCampKitPath(path)).toBe(true);
      expect(isProceduralModelPath(path)).toBe(true);
      expect(resolveProceduralCampKit(path)).not.toBeNull();
      expect(resolveProceduralModel(path)).not.toBeNull();
    }

    expect(isCampKitPath("procedural:camp:unknown")).toBe(false);
    expect(isCampKitPath("procedural:outpost:camp")).toBe(false);
    expect(resolveProceduralCampKit("/models/camp.glb")).toBeNull();
  });

  it.each(Object.entries(CAMP_KIT_PATHS))(
    "%s sits floorless on y=0 inside the hex under 2,600 triangles with clone-safe GPU TSL materials",
    (kind, path) => {
      const gltf = resolveProceduralCampKit(path)!;
      const meshes: Mesh[] = [];
      let totalTris = 0;
      gltf.scene.traverse((node) => {
        expect(node.scale.x).toBe(1);
        expect(node.scale.y).toBe(1);
        expect(node.scale.z).toBe(1);
        if (node instanceof Mesh) {
          expect(node.name).not.toMatch(/floor|slab|plinth|pad|baseplate/i);
          meshes.push(node);
          totalTris += countTriangles(node.geometry);
        }
      });

      expect(totalTris).toBeGreaterThan(400);
      expect(totalTris).toBeLessThanOrEqual(2_600);

      const body = meshes.find((mesh) => mesh.name.endsWith(":body"))!;
      const glow = meshes.find((mesh) => mesh.name.endsWith(":glow"))!;
      const cloth = meshes.find((mesh) => mesh.name.endsWith(":cloth"))!;
      const smoke = meshes.find((mesh) => mesh.name.endsWith(":smoke"));

      expect(body).toBeDefined();
      expect(glow).toBeDefined();
      expect((body.material as MeshStandardNodeMaterial).name).toBe("Procgen stone");
      expect(glow.material).toBeInstanceOf(MeshStandardNodeMaterial);
      expect((glow.material as MeshStandardNodeMaterial).positionNode).toBeTruthy();
      expect((glow.material as MeshStandardNodeMaterial).emissiveNode).toBeTruthy();
      expect(() => (glow.material as MeshStandardNodeMaterial).clone()).not.toThrow();

      if (kind === "occupied") {
        expect(cloth.material).toBeInstanceOf(MeshStandardNodeMaterial);
        expect((cloth.material as MeshStandardNodeMaterial).positionNode).toBeTruthy();
        expect(gltf.scene.userData.flagAnchors).toEqual([]);
        expect(meshes).toHaveLength(4);
        expect(smoke).toBeDefined();
        const smokeMaterial = smoke!.material as MeshStandardNodeMaterial;
        expect(smokeMaterial).toBeInstanceOf(MeshStandardNodeMaterial);
        expect(smokeMaterial.transparent).toBe(true);
        expect(smokeMaterial.depthWrite).toBe(false);
        expect(smokeMaterial.opacityNode).toBeTruthy();
        expect(smokeMaterial.emissiveNode).toBeTruthy();
        const windUniforms = findVector2Uniforms(smokeMaterial.positionNode);
        expect(windUniforms).toHaveLength(1);
        setCampWind({ windX: -0.65, windZ: 0.35 });
        expect(windUniforms[0].value.x).toBeCloseTo(-0.65, 5);
        expect(windUniforms[0].value.y).toBeCloseTo(0.35, 5);
        expect(cloth.userData.relationshipCloth).toBeUndefined();
      } else {
        expect(meshes).toHaveLength(2);
        expect(cloth).toBeUndefined();
        expect(smoke).toBeUndefined();
        const [standard, ...others] = gltf.scene.userData.flagAnchors;
        expect(others).toEqual([]);
        expect(standard.facing).toBe(0);
        expect(Math.hypot(standard.top[0], standard.top[2])).toBeLessThan(0.8);
        expect(standard.top[1]).toBeGreaterThan(0.9);
      }

      expect(measureLowHorizontalArea(body.geometry, 0.04)).toBeLessThan(0.18);

      const bounds = new Box3().setFromObject(gltf.scene);
      expect(bounds.min.y).toBeCloseTo(0, 4);
      expect(bounds.max.y).toBeGreaterThan(0.95);
      expect(bounds.max.y).toBeLessThan(1.3);
      expect(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x))).toBeLessThanOrEqual(HEX_APOTHEM + 0.03);
      expect(Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z))).toBeLessThanOrEqual(1.0);
    },
  );

  it("keeps the occupied camp center clearing open around the standing Troll guard position", () => {
    const gltf = resolveProceduralCampKit(CAMP_KIT_PATHS.occupied)!;
    const body = gltf.scene.children.find((node) => node.name.endsWith(":body")) as Mesh;
    const { beastZ } = frontierSiteComposition(StructureType.Camp);
    const pos = body.geometry.getAttribute("position");
    const vertex = new Vector3();
    let intrudingVertices = 0;
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i);
      if (vertex.y > 0.025 && Math.hypot(vertex.x, vertex.z - beastZ) < 0.24) {
        intrudingVertices += 1;
      }
    }
    expect(intrudingVertices).toBe(0);
  });

  it("gives occupied and freed TSL glow materials distinct program cache keys", () => {
    const occupied = resolveProceduralCampKit(CAMP_KIT_PATHS.occupied)!;
    const freed = resolveProceduralCampKit(CAMP_KIT_PATHS.freed)!;
    const meshOf = (scene: { children: unknown[] }, suffix: string) =>
      (scene.children as Mesh[]).find((node) => node.name.endsWith(suffix))!;

    const occupiedGlow = meshOf(occupied.scene, ":glow").material as { customProgramCacheKey(): string };
    const freedGlow = meshOf(freed.scene, ":glow").material as { customProgramCacheKey(): string };

    expect(occupiedGlow.customProgramCacheKey()).not.toBe(freedGlow.customProgramCacheKey());
  });

  it("mounts occupied camp in InstancedModel with TSL smoke non-shadow-casting and freed camp in SettlementModel flying its holder's realm banner", () => {
    const context = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      drawImage: vi.fn(),
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });

    const occupiedModel = new InstancedModel(resolveProceduralCampKit(CAMP_KIT_PATHS.occupied)!, 2, false, "Camp");
    expect(occupiedModel.instancedMeshes).toHaveLength(4);
    const smokeInstance = occupiedModel.instancedMeshes.find(
      (mesh) =>
        (mesh.material as MeshStandardNodeMaterial).transparent &&
        !(mesh.material as MeshStandardNodeMaterial).depthWrite,
    );
    expect(smokeInstance).toBeDefined();
    expect(smokeInstance!.castShadow).toBe(false);
    expect(smokeInstance!.receiveShadow).toBe(false);
    expect(smokeInstance!.renderOrder).toBe(11);
    occupiedModel.dispose();

    const freedModel = new SettlementModel(resolveProceduralCampKit(CAMP_KIT_PATHS.freed)!, 4, "realm");
    freedModel.setCount(aspects.length);
    const holders = aspects.map((aspect, index) => ({ order: orders[index * 3]!.orderId, aspect: aspect.id }));
    for (const [index, holder] of holders.entries()) freedModel.setOrderAt(index, holder.order, holder.aspect);
    const banner = freedModel.instancedMeshes.find((mesh) => mesh.geometry.getAttribute("settlementHeraldry"));
    expect(banner).toBeDefined();
    expect((banner!.material as MeshStandardNodeMaterial).positionNode).toBeTruthy();
    expect(Array.from(banner!.geometry.getAttribute("settlementHeraldry").array.slice(0, holders.length))).toEqual(
      holders.map((holder) => resolveRealmBannerRow(holder.order, holder.aspect)),
    );
    freedModel.dispose();
  });
});
