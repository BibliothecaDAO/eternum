import {
  AdditiveBlending,
  BackSide,
  DataTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { HexceptionAmbienceSystem } from "../hexception-ambience-system";

function createFixture() {
  const scene = new Scene();
  const system = new HexceptionAmbienceSystem(scene);
  return { scene, system };
}

function findPointLight(scene: Scene): PointLight | undefined {
  return scene.children.find((c) => c instanceof PointLight) as PointLight | undefined;
}

function findMeshWithPlane(scene: Scene): Mesh | undefined {
  return scene.children.find((c) => c instanceof Mesh && c.geometry instanceof PlaneGeometry) as Mesh | undefined;
}

function findMeshWithSphere(scene: Scene): Mesh | undefined {
  return scene.children.find((c) => c instanceof Mesh && c.geometry instanceof SphereGeometry) as Mesh | undefined;
}

function findAllPoints(scene: Scene): Points[] {
  return scene.children.filter((c) => c instanceof Points) as Points[];
}

function findPointsByColor(scene: Scene, colorHex: number): Points | undefined {
  return findAllPoints(scene).find((p) => {
    const mat = p.material as PointsMaterial;
    return mat.color.getHex() === colorHex;
  });
}

function findGroundFog(scene: Scene): Points | undefined {
  return findPointsByColor(scene, 0xeeddcc);
}

function findEdgeMist(scene: Scene): Points | undefined {
  return findPointsByColor(scene, 0x8866aa);
}

// ───────── Feature 1: Central Settlement Light ─────────

describe("CentralSettlementLight", () => {

  it("light has warm color (r > g > b)", () => {
    const { scene } = createFixture();
    const light = findPointLight(scene)!;
    const c = light.color;
    expect(c.r).toBeGreaterThan(c.g);
    expect(c.g).toBeGreaterThan(c.b);
  });

  it("intensity is higher when timeProgress is in night range (80-20) than day range (30-70)", () => {
    const { system, scene } = createFixture();
    const light = findPointLight(scene)!;

    system.setTimeProgress(50); // day
    const dayIntensity = light.intensity;

    system.setTimeProgress(0); // night
    const nightIntensity = light.intensity;

    expect(nightIntensity).toBeGreaterThan(dayIntensity);
  });

  it("setEnabled(false) dims the light to 0 and keeps it in the scene's lights", () => {
    const { system, scene } = createFixture();
    const light = findPointLight(scene)!;

    system.setEnabled(false);
    expect(light.intensity).toBe(0);
    expect(light.visible).toBe(true);
  });

  it("setEnabled(true) restores intensity", () => {
    const { system, scene } = createFixture();
    const light = findPointLight(scene)!;

    system.setTimeProgress(50);
    const beforeIntensity = light.intensity;

    system.setEnabled(false);
    system.setEnabled(true);

    expect(light.intensity).toBeCloseTo(beforeIntensity);
    expect(light.visible).toBe(true);
  });

  it("dispose() removes light from scene", () => {
    const { system, scene } = createFixture();
    expect(findPointLight(scene)).toBeDefined();

    system.dispose();
    expect(findPointLight(scene)).toBeUndefined();
  });
});

// ───────── Feature 2: Radial Color Temperature ─────────

describe("RadialColorTemperature", () => {

  it("DataTexture center pixel RGB has higher R than B (warm)", () => {
    const { scene } = createFixture();
    const mesh = findMeshWithPlane(scene)!;
    const mat = mesh.material as MeshBasicMaterial;
    const tex = mat.map as DataTexture;
    const data = tex.image.data as Uint8Array;
    // Center pixel at (64, 64) in 128x128
    const cx = 64;
    const cy = 64;
    const idx = (cy * 128 + cx) * 4;
    expect(data[idx]).toBeGreaterThan(data[idx + 2]); // R > B
  });

  it("DataTexture edge pixel has near-zero alpha", () => {
    const { scene } = createFixture();
    const mesh = findMeshWithPlane(scene)!;
    const mat = mesh.material as MeshBasicMaterial;
    const tex = mat.map as DataTexture;
    const data = tex.image.data as Uint8Array;
    // Edge pixel at (0, 0)
    const idx = 0;
    expect(data[idx + 3]).toBeLessThan(5);
  });

  it("opacity modulates with timeProgress — higher at night", () => {
    const { system, scene } = createFixture();
    const mesh = findMeshWithPlane(scene)!;
    const mat = mesh.material as MeshBasicMaterial;

    system.setTimeProgress(50); // day
    const dayOpacity = mat.opacity;

    system.setTimeProgress(0); // night
    const nightOpacity = mat.opacity;

    expect(nightOpacity).toBeGreaterThan(dayOpacity);
  });

  it("setEnabled(false) sets mesh.visible to false", () => {
    const { system, scene } = createFixture();
    const mesh = findMeshWithPlane(scene)!;

    system.setEnabled(false);
    expect(mesh.visible).toBe(false);
  });

  it("dispose() removes mesh, disposes geometry/material/texture", () => {
    const { system, scene } = createFixture();
    const mesh = findMeshWithPlane(scene)!;
    expect(mesh).toBeDefined();

    system.dispose();
    expect(findMeshWithPlane(scene)).toBeUndefined();
  });
});

// ───────── Feature 6: Subtle Background ─────────

describe("SubtleBackground", () => {

  it("DataTexture has some bright pixels (stars) against dark background", () => {
    const { scene } = createFixture();
    const mesh = findMeshWithSphere(scene)!;
    const mat = mesh.material as MeshBasicMaterial;
    const tex = mat.map as DataTexture;
    const data = tex.image.data as Uint8Array;

    // Count pixels brighter than threshold (stars)
    let brightCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 100 || data[i + 1] > 100 || data[i + 2] > 100) {
        brightCount++;
      }
    }
    expect(brightCount).toBeGreaterThan(50);
  });

  it("base color of texture is darker than 0x2a1a3e", () => {
    const { scene } = createFixture();
    const mesh = findMeshWithSphere(scene)!;
    const mat = mesh.material as MeshBasicMaterial;
    const tex = mat.map as DataTexture;
    const data = tex.image.data as Uint8Array;

    // Sample a non-star pixel near center
    const size = 256;
    const cx = 128;
    const cy = 128;
    const idx = (cy * size + cx) * 4;
    // 0x2a1a3e = r:42 g:26 b:62
    // Base center is 0x1a0e2a = r:26 g:14 b:42 which is darker
    expect(data[idx]).toBeLessThanOrEqual(42);
    expect(data[idx + 1]).toBeLessThanOrEqual(26);
    expect(data[idx + 2]).toBeLessThanOrEqual(62);
  });

  it("material opacity is higher during night timeProgress than day", () => {
    const { system, scene } = createFixture();
    const mesh = findMeshWithSphere(scene)!;
    const mat = mesh.material as MeshBasicMaterial;

    system.setTimeProgress(50); // day
    const dayOpacity = mat.opacity;

    system.setTimeProgress(0); // night
    const nightOpacity = mat.opacity;

    expect(nightOpacity).toBeGreaterThan(dayOpacity);
  });

  it("setEnabled(false) sets visible to false", () => {
    const { system, scene } = createFixture();
    const mesh = findMeshWithSphere(scene)!;

    system.setEnabled(false);
    expect(mesh.visible).toBe(false);
  });

  it("dispose() removes sphere, disposes geometry/material/texture", () => {
    const { system, scene } = createFixture();
    expect(findMeshWithSphere(scene)).toBeDefined();

    system.dispose();
    expect(findMeshWithSphere(scene)).toBeUndefined();
  });
});

// ───────── Feature 3: Ground Fog Layer ─────────

describe("GroundFogLayer", () => {

  it("all initial particle Y positions are between 0.05 and 0.4", () => {
    const { scene } = createFixture();
    const fog = findGroundFog(scene)!;
    const positions = fog.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      expect(y).toBeGreaterThanOrEqual(0.05);
      expect(y).toBeLessThanOrEqual(0.4);
    }
  });

  it("all particle positions are within spawnRadius of center", () => {
    const { scene } = createFixture();
    const fog = findGroundFog(scene)!;
    const positions = fog.geometry.getAttribute("position");
    const spawnRadius = 8;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const dist = Math.sqrt(x * x + z * z);
      expect(dist).toBeLessThanOrEqual(spawnRadius + 0.01);
    }
  });

  it("after update(), particles have moved (positions changed)", () => {
    const { system, scene } = createFixture();
    const fog = findGroundFog(scene)!;
    const positions = fog.geometry.getAttribute("position");

    // Capture initial positions
    const initialPositions: number[] = [];
    for (let i = 0; i < positions.count * 3; i++) {
      initialPositions.push((positions.array as Float32Array)[i]);
    }

    // Run several updates
    for (let i = 0; i < 10; i++) {
      system.update(0.016);
    }

    // Check that at least some positions changed
    let changed = false;
    for (let i = 0; i < positions.count * 3; i++) {
      if (Math.abs((positions.array as Float32Array)[i] - initialPositions[i]) > 0.0001) {
        changed = true;
        break;
      }
    }
    expect(changed).toBe(true);
  });

  it("setWeatherIntensity(1.0) sets material opacity to 0", () => {
    const { system, scene } = createFixture();
    const fog = findGroundFog(scene)!;
    const mat = fog.material as PointsMaterial;

    system.setWeatherIntensity(1.0);
    system.update(0.016); // trigger opacity update
    expect(mat.opacity).toBeCloseTo(0);
  });

  it("setTimeProgress in dawn/dusk range increases opacity vs noon", () => {
    const { system, scene } = createFixture();
    const fog = findGroundFog(scene)!;
    const mat = fog.material as PointsMaterial;

    system.setTimeProgress(50); // noon
    system.update(0.016);
    const noonOpacity = mat.opacity;

    system.setTimeProgress(25); // dawn
    system.update(0.016);
    const dawnOpacity = mat.opacity;

    expect(dawnOpacity).toBeGreaterThan(noonOpacity);
  });

  it("setEnabled(false) sets Points.visible to false", () => {
    const { system, scene } = createFixture();
    const fog = findGroundFog(scene)!;

    system.setEnabled(false);
    expect(fog.visible).toBe(false);
  });

  it("dispose() removes Points, disposes geometry and material", () => {
    const { system, scene } = createFixture();
    expect(findGroundFog(scene)).toBeDefined();

    system.dispose();
    expect(findGroundFog(scene)).toBeUndefined();
  });
});

// ───────── Feature 4: Edge Boundary Mist ─────────

describe("EdgeBoundaryMist", () => {

  it("no particles placed within 60% of grid radius from center", () => {
    const { system, scene } = createFixture();
    const gridRadius = 10;
    system.setup(new Vector3(0, 0, 0), gridRadius);
    const mist = findEdgeMist(scene)!;
    const positions = mist.geometry.getAttribute("position");
    const innerLimit = gridRadius * 0.6;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const dist = Math.sqrt(x * x + z * z);
      expect(dist).toBeGreaterThanOrEqual(innerLimit - 0.01);
    }
  });

  it("all particles placed between 60% and 120% of grid radius", () => {
    const { system, scene } = createFixture();
    const gridRadius = 10;
    system.setup(new Vector3(0, 0, 0), gridRadius);
    const mist = findEdgeMist(scene)!;
    const positions = mist.geometry.getAttribute("position");
    const innerLimit = gridRadius * 0.6;
    const outerLimit = gridRadius * 1.2;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const dist = Math.sqrt(x * x + z * z);
      expect(dist).toBeGreaterThanOrEqual(innerLimit - 0.01);
      expect(dist).toBeLessThanOrEqual(outerLimit + 0.01);
    }
  });

  it("after multiple updates, particles have drifted (slow circular motion)", () => {
    const { system, scene } = createFixture();
    system.setup(new Vector3(0, 0, 0), 10);
    const mist = findEdgeMist(scene)!;
    const positions = mist.geometry.getAttribute("position");

    const initialPositions: number[] = [];
    for (let i = 0; i < positions.count * 3; i++) {
      initialPositions.push((positions.array as Float32Array)[i]);
    }

    for (let i = 0; i < 20; i++) {
      system.update(0.016);
    }

    let changed = false;
    for (let i = 0; i < positions.count * 3; i++) {
      if (Math.abs((positions.array as Float32Array)[i] - initialPositions[i]) > 0.0001) {
        changed = true;
        break;
      }
    }
    expect(changed).toBe(true);
  });

  it("setEnabled(false) sets visible to false", () => {
    const { system, scene } = createFixture();
    system.setup(new Vector3(0, 0, 0), 10);
    const mist = findEdgeMist(scene)!;

    system.setEnabled(false);
    expect(mist.visible).toBe(false);
  });

  it("dispose() cleans up geometry, material, removes from scene", () => {
    const { system, scene } = createFixture();
    system.setup(new Vector3(0, 0, 0), 10);
    expect(findEdgeMist(scene)).toBeDefined();

    system.dispose();
    expect(findEdgeMist(scene)).toBeUndefined();
  });
});

describe("ambient motion preferences", () => {
  it("freezes particle positions when motion is reduced and resumes without rebuilding", () => {
    const { scene, system } = createFixture();
    system.setup(new Vector3(17, 0, 15), 4);
    system.update(1);
    const particles = findAllPoints(scene);
    const before = particles.map((points) => Array.from(points.geometry.attributes.position.array));
    system.setReducedMotion(true);
    system.update(10);
    expect(particles.map((points) => Array.from(points.geometry.attributes.position.array))).toEqual(before);
    system.setReducedMotion(false);
    system.update(1);
    expect(particles.map((points) => Array.from(points.geometry.attributes.position.array))).not.toEqual(before);
    system.dispose();
  });

  it("preserves clear ambience when entering another settlement", () => {
    const { scene, system } = createFixture();
    system.setFogEnabled(false);
    system.setEdgeMistEnabled(false);
    system.setup(new Vector3(17, 0, 15), 4);
    expect(findAllPoints(scene).every((points) => !points.visible)).toBe(true);
    system.setup(new Vector3(17, 0, 15), 5);
    expect(findAllPoints(scene).every((points) => !points.visible)).toBe(true);
    system.dispose();
  });
});
