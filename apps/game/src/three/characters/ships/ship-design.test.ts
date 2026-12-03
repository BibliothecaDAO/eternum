// @vitest-environment node
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  NoToneMapping,
  PerspectiveCamera,
  RenderTarget,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGPUCoordinateSystem,
  type Material,
} from "three";
import { context, emissive, mrt, output } from "three/tsl";
import * as THREE_WEBGPU from "three/webgpu";
import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { mapAnimationTime } from "../../effects/endgame/state";
import { isProcgenMasonryMaterial } from "../../structures/procgen-masonry-material";
import { isProceduralModelPath, resolveProceduralModel } from "../../structures/procedural-model-resolver";
import { SHIP_WORLD_SCALE, bakeShipWorldScale, type ShipArmyClass, type ShipTier } from "./ship-design";
import {
  createProceduralShipTemplate,
  isProceduralShipPath,
  parseProceduralShipPath,
  proceduralShipPath,
  resolveProceduralShipKit,
} from "./ship-kit";
import { createOwnershipPennantMaterial, createOwnershipSailMaterial } from "./ship-sail-material";

const classes: ShipArmyClass[] = ["knight", "archer", "paladin"];
const tiers: ShipTier[] = [1, 2, 3];

interface VertexInput {
  readonly position: readonly [number, number, number];
  readonly uv: readonly [number, number];
  readonly mastClearanceZ: number;
}

type EvalResult = number | readonly number[];

function asNumber(value: EvalResult): number {
  if (typeof value !== "number") throw new Error(`Expected scalar TSL value, got vector of length ${value.length}`);
  return value;
}

function evalTslNode(node: unknown, vertex: VertexInput): EvalResult {
  if (!node || typeof node !== "object") throw new Error("Missing TSL node");
  const n = node as Record<string, unknown>;
  if (n.isVarNode) return evalTslNode(n.node, vertex);
  if (n.isConstNode || n.isUniformNode) return asNumber(n.value as number);
  if (typeof n._attributeName === "string") {
    if (n._attributeName === "position") return vertex.position;
    if (n._attributeName === "uv") return vertex.uv;
    if (n._attributeName === "aMastClearanceZ") return vertex.mastClearanceZ;
    throw new Error(`Unsupported TSL attribute: ${n._attributeName}`);
  }
  if (n.isSplitNode) {
    const vec = evalTslNode(n.node, vertex);
    if (!Array.isArray(vec)) throw new Error("Expected vector for SplitNode");
    const index = n.components === "x" ? 0 : n.components === "y" ? 1 : n.components === "z" ? 2 : -1;
    if (index < 0) throw new Error(`Unsupported SplitNode components: ${String(n.components)}`);
    return vec[index];
  }
  if (Array.isArray(n.nodes)) {
    return n.nodes.map((child) => asNumber(evalTslNode(child, vertex)));
  }
  if (n.isOperatorNode) {
    const a = asNumber(evalTslNode(n.aNode, vertex));
    const b = asNumber(evalTslNode(n.bNode, vertex));
    if (n.op === "+") return a + b;
    if (n.op === "-") return a - b;
    if (n.op === "*") return a * b;
    if (n.op === "/") return a / b;
    throw new Error(`Unsupported TSL operator: ${String(n.op)}`);
  }
  if (n.isMathNode) {
    const a = asNumber(evalTslNode(n.aNode, vertex));
    if (n.method === "sin") return Math.sin(a);
    if (n.method === "cos") return Math.cos(a);
    if (n.method === "abs") return Math.abs(a);
    if (n.method === "negate") return -a;
    const b = asNumber(evalTslNode(n.bNode, vertex));
    if (n.method === "min") return Math.min(a, b);
    if (n.method === "max") return Math.max(a, b);
    const c = asNumber(evalTslNode(n.cNode, vertex));
    if (n.method === "mix") return a + (b - a) * c;
    throw new Error(`Unsupported TSL math method: ${String(n.method)}`);
  }
  throw new Error(`Unsupported TSL node: ${String(n.constructor?.name ?? "unknown")}`);
}

function evaluatePositionNode(positionNode: unknown, vertex: VertexInput, out: Vector3): Vector3 {
  const result = evalTslNode(positionNode, vertex);
  if (!Array.isArray(result) || result.length !== 3) {
    throw new Error("Expected vec3 result from positionNode");
  }
  return out.set(result[0], result[1], result[2]);
}

function disposeTemplate(template: Group): void {
  template.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) material.dispose();
  });
}

describe("Procedural naval fleet kit", () => {
  it("resolves all 9 class and tier procedural ship paths and rejects invalid ones", () => {
    for (const army of classes) {
      for (const tier of tiers) {
        const path = proceduralShipPath(army, tier);
        expect(isProceduralShipPath(path)).toBe(true);
        expect(isProceduralModelPath(path)).toBe(true);
        expect(parseProceduralShipPath(path)).toEqual({ army, tier });
        const gltf = resolveProceduralModel(path);
        expect(gltf).not.toBeNull();
        expect(gltf!.scene.name).toBe(`ship-${army}-t${tier}`);
        disposeTemplate(gltf!.scene);
      }
    }
    expect(isProceduralShipPath("ships/knight-t1.glb")).toBe(false);
    expect(isProceduralShipPath("procedural:ship:dragon:t1")).toBe(false);
    expect(resolveProceduralShipKit("troops/knight-t1.glb")).toBeNull();
  });

  it("builds 3 draws per ship with distinct tier progression and zero hull textures", () => {
    const classSignatures = new Set<string>();
    for (const army of classes) {
      const tierTriangles: number[] = [];
      for (const tier of tiers) {
        const template = createProceduralShipTemplate(army, tier);
        const meshes: Mesh[] = [];
        template.traverse((node) => {
          if (node instanceof Mesh) meshes.push(node);
        });
        expect(meshes).toHaveLength(3);

        const hull = template.getObjectByName("FleetHull") as Mesh;
        const sail = template.getObjectByName("Sail_0") as Mesh;
        const pennant = template.getObjectByName("Pennant_0") as Mesh;
        expect(hull).toBeInstanceOf(Mesh);
        expect(sail).toBeInstanceOf(Mesh);
        expect(pennant).toBeInstanceOf(Mesh);

        expect(isProcgenMasonryMaterial(hull.material as Material)).toBe(true);
        expect(hull.geometry.getAttribute("normal")).toBeDefined();
        expect(hull.geometry.getAttribute("color")).toBeDefined();
        expect((hull.material as Material & { map?: unknown }).map ?? null).toBeNull();

        expect(sail.geometry.getAttribute("uv")).toBeDefined();
        expect(sail.geometry.getAttribute("aMastClearanceZ")).toBeDefined();
        expect(sail.userData.sailCount).toBe(tier === 1 ? 1 : 2);
        expect(pennant.geometry.getAttribute("uv")).toBeDefined();

        const triangles = meshes.reduce(
          (sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3,
          0,
        );
        tierTriangles.push(triangles);
        expect(triangles).toBeGreaterThan(1000);
        expect(triangles).toBeLessThan(15000);
        if (tier === 3) classSignatures.add(`${army}:${triangles}`);
        disposeTemplate(template);
      }
      expect(tierTriangles[0]).toBeLessThan(tierTriangles[1]);
      expect(tierTriangles[1]).toBeLessThan(tierTriangles[2]);
    }
    expect(classSignatures.size).toBe(3);
  });

  it("keeps the worldmap GPU sail shader strictly forward of its mast", () => {
    const out = new Vector3();
    const prevTime = mapAnimationTime.value;
    try {
      for (const army of classes) {
        for (const tier of tiers) {
          const template = createProceduralShipTemplate(army, tier);
          const sail = template.getObjectByName("Sail_0") as Mesh;
          const pos = sail.geometry.attributes.position;
          const clearance = sail.geometry.attributes.aMastClearanceZ;

          for (let i = 0; i < pos.count; i++) {
            expect(pos.getZ(i)).toBeLessThan(clearance.getX(i) - 0.05);
          }

          const worldTemplate = createProceduralShipTemplate(army, tier);
          bakeShipWorldScale(worldTemplate);
          const worldSail = worldTemplate.getObjectByName("Sail_0") as Mesh;
          const worldPennant = worldTemplate.getObjectByName("Pennant_0") as Mesh;
          const worldSailMat = createOwnershipSailMaterial(worldSail.material as MeshStandardMaterial);
          const worldPennantMat = createOwnershipPennantMaterial(worldPennant.material as MeshStandardMaterial);
          expect(worldSailMat.positionNode).not.toBeNull();
          expect(worldPennantMat.positionNode).not.toBeNull();

          const bakedPos = worldSail.geometry.attributes.position;
          const bakedUv = worldSail.geometry.attributes.uv;
          const bakedClearance = worldSail.geometry.attributes.aMastClearanceZ;

          mapAnimationTime.value = 1.5;
          let maxWorldBillow = 0;
          for (let i = 0; i < bakedPos.count; i++) {
            const restZ = bakedPos.getZ(i);
            const worldClearanceZ = -bakedClearance.getX(i) * SHIP_WORLD_SCALE;
            expect(restZ).toBeGreaterThan(worldClearanceZ + 0.01);
            evaluatePositionNode(
              worldSailMat.positionNode,
              {
                position: [bakedPos.getX(i), bakedPos.getY(i), restZ],
                uv: [bakedUv.getX(i), bakedUv.getY(i)],
                mastClearanceZ: bakedClearance.getX(i),
              },
              out,
            );
            expect(out.z).toBeGreaterThanOrEqual(restZ - 1e-6);
            maxWorldBillow = Math.max(maxWorldBillow, out.z - restZ);
          }
          expect(maxWorldBillow).toBeGreaterThan(0.02);

          worldSailMat.dispose();
          worldPennantMat.dispose();
          disposeTemplate(worldTemplate);
          disposeTemplate(template);
        }
      }
    } finally {
      mapAnimationTime.value = prevTime;
    }
  });

  it("retires all shipped fleet GLBs under public/models/ships", () => {
    const shipsDir = fileURLToPath(new URL("../../../../public/models/ships", import.meta.url));
    const remaining = existsSync(shipsDir) ? readdirSync(shipsDir).filter((file) => file.endsWith(".glb")) : [];
    expect(remaining).toEqual([]);
  });

  it("compiles Fleet Ownership sail and pennant materials cleanly to WGSL with MRT outputs and pre-instance cloth motion", () => {
    const buildMrtWgsl = (object: Mesh) => {
      const mrtNode = mrt({ output, emissive });
      const rt = new RenderTarget(64, 64, { count: 2 });
      rt.textures[0]!.name = "output";
      rt.textures[1]!.name = "emissive";
      const renderer = {
        backend: {
          isWebGPUBackend: true,
          capabilities: { getUniformBufferLimit: () => 65536, getMaxAnisotropy: () => 1 },
          utils: { getTextureSampleData: () => ({ primarySamples: 1 }) },
          hasFeature: () => false,
          compatibilityMode: false,
        },
        hasFeature: () => false,
        coordinateSystem: WebGPUCoordinateSystem,
        toneMapping: NoToneMapping,
        outputColorSpace: SRGBColorSpace,
        shadowMap: { enabled: false },
        lighting: { enabled: false },
        getOutputRenderTarget: () => rt,
        getRenderTarget: () => rt,
        getColorBufferType: () => HalfFloatType,
        getMRT: () => mrtNode,
        isWebGPURenderer: true,
        contextNode: context({}),
        library: {
          fromMaterial: (material: Material) => material,
          getLightingModel: () => null,
          getToneMappingFunction: () => null,
        },
        nodes: { getCacheKey: () => 0 },
        depth: true,
        debug: { diagnostics: { keywords: false } },
        inspector: { init: () => {} },
      };
      const WgslBuilderCtor = (
        THREE_WEBGPU as unknown as {
          WGSLNodeBuilder: new (
            mesh: Mesh,
            targetRenderer: unknown,
          ) => {
            scene: Scene;
            camera: PerspectiveCamera;
            build(): void;
            vertexShader?: string;
            fragmentShader?: string;
          };
        }
      ).WGSLNodeBuilder;
      const builder = new WgslBuilderCtor(object, renderer);
      builder.scene = new Scene();
      builder.camera = new PerspectiveCamera();
      builder.build();
      rt.dispose();
      if (!builder.vertexShader || !builder.fragmentShader) throw new Error("the WGSL builder wrote no shader");
      return { vertex: builder.vertexShader, fragment: builder.fragmentShader };
    };

    const locationsIn = (wgsl: string, sectionPattern: RegExp): string[] => {
      const match = sectionPattern.exec(wgsl);
      return match ? [...match[1]!.matchAll(/@location\(\s*(\d+)\s*\)/g)].map((entry) => entry[1]!) : [];
    };

    const template = createProceduralShipTemplate("knight", 3);
    bakeShipWorldScale(template);
    const sailSource = template.getObjectByName("Sail_0") as Mesh;
    const pennantSource = template.getObjectByName("Pennant_0") as Mesh;
    const sailMat = createOwnershipSailMaterial(sailSource.material as MeshStandardMaterial);
    const pennantMat = createOwnershipPennantMaterial(pennantSource.material as MeshStandardMaterial);

    try {
      for (const [geometry, material, label] of [
        [sailSource.geometry, sailMat, "Fleet Ownership sail"],
        [pennantSource.geometry, pennantMat, "Fleet Ownership pennant"],
      ] as const) {
        expect(material.fragmentNode, `${label} must stay on standard MRT output`).toBeNull();
        const instanced = new InstancedMesh(geometry, material, 4);
        instanced.instanceColor = new InstancedBufferAttribute(new Float32Array(4 * 3), 3);

        const instancedWgsl = buildMrtWgsl(instanced);
        expect(instancedWgsl.fragment, `${label} writes output target`).toMatch(/@location\(\s*0\s*\)/);
        expect(instancedWgsl.fragment, `${label} writes emissive target`).toMatch(/@location\(\s*1\s*\)/);

        const vertexVaryings = locationsIn(instancedWgsl.vertex, /struct\s+VaryingsStruct\s*\{([\s\S]*?)\}/);
        const fragmentInputs = locationsIn(instancedWgsl.fragment, /@fragment\s*fn\s+main\(([\s\S]*?)\)\s*->/);
        expect(fragmentInputs.length, `${label} declares fragment varyings`).toBeGreaterThan(0);
        for (const loc of fragmentInputs) {
          expect(vertexVaryings, `${label} varying location ${loc}`).toContain(loc);
        }

        const positionAssigns = [...instancedWgsl.vertex.matchAll(/positionLocal\s*=\s*([^;]+);/g)].map((entry) =>
          entry[1]!.trim(),
        );
        expect(positionAssigns.length, `${label} updates positionLocal before instancing`).toBeGreaterThanOrEqual(3);
        expect(positionAssigns.at(-1), `${label} applies instanceMatrix last`).toMatch(/instanceIndex/);

        const plainMesh = new Mesh(geometry, material);
        const plainWgsl = buildMrtWgsl(plainMesh);
        const plainVaryings = locationsIn(plainWgsl.vertex, /struct\s+VaryingsStruct\s*\{([\s\S]*?)\}/);
        const plainInputs = locationsIn(plainWgsl.fragment, /@fragment\s*fn\s+main\(([\s\S]*?)\)\s*->/);
        for (const loc of nonEmpty(plainInputs)) {
          expect(plainVaryings, `${label} non-instanced varying location ${loc}`).toContain(loc);
        }
        expect(instancedWgsl.fragment, `${label} reads its instance colour`).toContain("vInstanceColor");
        expect(plainWgsl.fragment).not.toContain("vInstanceColor");
      }
    } finally {
      sailMat.dispose();
      pennantMat.dispose();
      disposeTemplate(template);
    }
  });
});
