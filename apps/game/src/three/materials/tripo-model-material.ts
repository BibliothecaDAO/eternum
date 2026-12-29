import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  Color,
  DoubleSide,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
  NoColorSpace,
  SRGBColorSpace,
  type Texture,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import type NodeBuilder from "three/src/nodes/core/NodeBuilder.js";
import { formInKeyLight } from "./figure-light";
import { instanceColor } from "three/src/nodes/accessors/Instance.js";
import {
  bumpMap,
  clamp,
  color,
  diffuseColor,
  dot,
  float,
  materialAO,
  materialColor,
  max,
  min,
  mix,
  normalView,
  positionGeometry,
  positionViewDirection,
  pow,
  smoothstep,
  materialReference,
  userData,
  vec3,
  vec4,
} from "three/tsl";
import spec from "./tripo-model-material.json";
import { resolveTripoPbr } from "./tripo-pbr-rules.mjs";

const LUMA_WEIGHTS = vec3(0.2126, 0.7152, 0.0722);
const RIM_COLOR = color(new Color(spec.rim.color));
export const OWNER_CLOTH_COLOR = "ownerClothColor";
export const ARMOUR_TINT = "armourTint";
const KEEPS_PAINT = "keepsPaint";
const STANDS_ON_THE_MAP = "standsOnTheMap";

class TripoStandardNodeMaterial extends MeshStandardNodeMaterial {
  override customProgramCacheKey(): string {
    return `${super.customProgramCacheKey()}|${this.userData[KEEPS_PAINT] === true}|${this.userData[STANDS_ON_THE_MAP] === true}`;
  }

  override setupDiffuseColor(builder: NodeBuilder): void {
    if (!isTripoTroopMaterial(this)) {
      super.setupDiffuseColor(builder);
      return;
    }
    const baseRgb = surfaceRgb;
    const calibrated = buildCalibratedColorNode(baseRgb, true);
    const mesh = builder.object as Mesh;
    const armoured = mesh.userData[ARMOUR_TINT] instanceof Color ? tintArmour(baseRgb, calibrated) : calibrated;
    const painted = applyTroopOwnershipCloth(
      baseRgb,
      armoured,
      this.userData[KEEPS_PAINT] ? null : resolveOwnerColorNode(mesh),
    );
    const shown = this.userData[STANDS_ON_THE_MAP] ? formInKeyLight(painted) : painted;
    diffuseColor.assign(vec4(shown, float(this.opacity)));
  }
}

export function isTripoModelMaterial(material: Material | null | undefined): boolean {
  return Boolean(material?.userData?.tripoMaterial);
}

export function isTripoTroopMaterial(material: Material | null | undefined): boolean {
  return Boolean(material?.userData?.ownershipCloth);
}

export const isTripoTroopNodeMaterial = (material: unknown): material is MeshStandardNodeMaterial =>
  material instanceof TripoStandardNodeMaterial && isTripoTroopMaterial(material);

export function lightTroopMaterialForMap(plain: MeshStandardNodeMaterial): MeshStandardNodeMaterial {
  const lit = plain.clone();
  lit.userData[STANDS_ON_THE_MAP] = true;
  return lit;
}

export function repaintTroopMaterial(
  worn: MeshStandardNodeMaterial,
  paint: Texture,
  { dyed }: { dyed: boolean },
): MeshStandardNodeMaterial {
  const repainted = worn.clone();
  layPaintAs(worn.map, paint);
  repainted.map = paint;
  repainted.userData[KEEPS_PAINT] = !dyed;
  return repainted;
}

function layPaintAs(replaced: Texture | null, paint: Texture): void {
  if (!replaced) throw new Error("A troop's painted part has no colour texture to replace");
  paint.colorSpace = replaced.colorSpace;
  paint.flipY = replaced.flipY;
  paint.wrapS = replaced.wrapS;
  paint.wrapT = replaced.wrapT;
  paint.channel = replaced.channel;
  paint.anisotropy = replaced.anisotropy;
  paint.needsUpdate = true;
}

export function isTripoModelMesh(mesh: Mesh): boolean {
  if (typeof mesh.userData?.assetKind === "string") return true;
  const material = mesh.material;
  return Array.isArray(material) ? material.some(isTripoModelMaterial) : isTripoModelMaterial(material);
}

export function createTripoModelMaterial(source: MeshStandardMaterial): MeshStandardNodeMaterial {
  const ownershipCloth = isTripoTroopMaterial(source);
  const material = new TripoStandardNodeMaterial();
  copySurfaceProperties(source, material);
  enforceTextureColorSpaces(material);
  applyPbrRanges(source, material);
  applyBloomSafeEmissive(source, material);
  attachShadingNodes(source, material, ownershipCloth);
  material.userData = { ...source.userData, tripoMaterial: true, ...(ownershipCloth ? { ownershipCloth: true } : {}) };
  return material;
}

function copySurfaceProperties(source: MeshStandardMaterial, target: MeshStandardNodeMaterial): void {
  target.name = source.name;
  target.color.copy(source.color);
  target.map = source.map;
  target.normalMap = source.normalMap;
  target.normalScale.copy(source.normalScale);
  target.aoMap = source.aoMap;
  target.roughnessMap = source.roughnessMap;
  target.metalnessMap = source.metalnessMap;
  target.emissiveMap = source.emissiveMap;
  target.emissive.copy(source.emissive);
  target.alphaMap = source.alphaMap;
  target.alphaTest = source.alphaTest;
  target.transparent = source.transparent;
  target.opacity = source.opacity;
  target.depthTest = source.depthTest;
  target.depthWrite = source.depthWrite;
  target.vertexColors = source.vertexColors;
  target.fog = source.fog;
  target.envMap = source.envMap;
  target.envMapIntensity = Math.min(Math.max(source.envMapIntensity, 0.5), 1.0);
  if (spec.doubleSided) {
    target.side = DoubleSide;
  }
}

function enforceTextureColorSpaces(material: MeshStandardNodeMaterial): void {
  setColorSpace(material.map, SRGBColorSpace);
  setColorSpace(material.emissiveMap, SRGBColorSpace);
  setColorSpace(material.normalMap, NoColorSpace);
  setColorSpace(material.aoMap, NoColorSpace);
  setColorSpace(material.roughnessMap, NoColorSpace);
  setColorSpace(material.metalnessMap, NoColorSpace);
}

function setColorSpace(map: Texture | null, space: typeof SRGBColorSpace | typeof NoColorSpace): void {
  if (!map || map.colorSpace === space) return;
  map.colorSpace = space;
  map.needsUpdate = true;
}

function applyPbrRanges(source: MeshStandardMaterial, target: MeshStandardNodeMaterial): void {
  const resolved = resolveSourcePbr(source);
  target.roughness = resolved.roughness;
  target.metalness = resolved.metalness;
  if (resolved.normalScaleX !== null && resolved.normalScaleY !== null) {
    target.normalScale.set(resolved.normalScaleX, resolved.normalScaleY);
  }
  target.aoMapIntensity = resolved.aoMapIntensity;
}

function applyBloomSafeEmissive(source: MeshStandardMaterial, target: MeshStandardNodeMaterial): void {
  const resolved = resolveSourcePbr(source);
  if (!resolved.hasEmissiveAccent) {
    target.emissive.setHex(0x000000);
    target.emissiveIntensity = 0;
    return;
  }
  target.emissiveIntensity = resolved.emissiveIntensity;
}

function resolveSourcePbr(source: MeshStandardMaterial) {
  return resolveTripoPbr(
    {
      roughness: source.roughness,
      metalness: source.metalness,
      hasRoughnessMap: Boolean(source.roughnessMap),
      hasMetalnessMap: Boolean(source.metalnessMap),
      hasNormalMap: Boolean(source.normalMap),
      normalScaleX: source.normalScale.x,
      normalScaleY: source.normalScale.y,
      hasEmissiveMap: Boolean(source.emissiveMap),
      emissivePeak: Math.max(source.emissive.r, source.emissive.g, source.emissive.b) * source.emissiveIntensity,
      emissiveIntensity: source.emissiveIntensity,
    },
    spec,
  );
}

const surfaceRgb = materialColor.rgb;
const calibratedColor = buildCalibratedColorNode(surfaceRgb, false);
const groundContact = buildGroundContactAoNode();
const mappedGroundContact = materialAO.mul(groundContact);
const derivedRoughness = buildDerivedRoughnessNode(surfaceRgb);
const derivedMetalness = buildDerivedMetalnessNode(surfaceRgb);
const relief = materialReference("bumpMap", "texture") as unknown as Node<"vec4">;
const surfaceNormal = bumpMap(dot(relief.rgb, LUMA_WEIGHTS), float(spec.normal.bumpScale));

function attachShadingNodes(
  source: MeshStandardMaterial,
  target: MeshStandardNodeMaterial,
  ownershipCloth: boolean,
): void {
  if (!ownershipCloth) target.colorNode = calibratedColor;
  target.aoNode = source.aoMap ? mappedGroundContact : groundContact;
  if (!source.roughnessMap) target.roughnessNode = derivedRoughness;
  if (!source.metalnessMap) target.metalnessNode = derivedMetalness;
  if (!source.normalMap && source.map) {
    target.bumpMap = source.map;
    target.normalNode = surfaceNormal;
  }
}

function buildCalibratedColorNode(baseRgb: typeof surfaceRgb, troopLift: boolean) {
  const { foliage, sat: rawSat, luma: rawLuma } = classifyMaterialMasks(baseRgb);
  const shadowLift = troopLift ? spec.troop.shadowLift : spec.albedo.shadowLift;
  const shadowRange = troopLift ? spec.troop.shadowRange : spec.albedo.shadowRange;
  const lift = float(shadowLift).mul(smoothstep(0, shadowRange, rawLuma).oneMinus());
  const lifted = baseRgb.add(vec3(lift, lift, lift));
  const pivot = float(spec.albedo.pivot);
  const contrasted = pow(max(lifted.div(pivot), float(0.0001)), float(spec.albedo.contrast)).mul(pivot);
  const luma = dot(contrasted, LUMA_WEIGHTS);
  const hi = max(contrasted.r, max(contrasted.g, contrasted.b));
  const lo = min(contrasted.r, min(contrasted.g, contrasted.b));
  const sat = hi.sub(lo).div(max(hi, float(0.0001)));
  const boost = float(1).add(float(spec.albedo.vibrance).mul(float(1).sub(sat.mul(0.75))));
  const vibrant = mix(vec3(luma, luma, luma), contrasted, boost);
  const neutralStone = float(1)
    .sub(foliage)
    .mul(smoothstep(0.16, 0.34, rawSat).oneMinus());
  const darkBasalt = float(1)
    .sub(foliage)
    .mul(smoothstep(0.02, 0.11, rawLuma).oneMinus())
    .mul(smoothstep(0.32, 0.55, rawSat).oneMinus());
  const warmMask = clamp(max(neutralStone.mul(0.78), darkBasalt), float(0), float(1));
  const warmed = vibrant.mul(
    vec3(
      float(1).add(warmMask.mul(spec.albedo.warmStone.red)),
      float(1).add(warmMask.mul(spec.albedo.warmStone.green)),
      float(1).add(warmMask.mul(spec.albedo.warmStone.blue)),
    ),
  );
  const graded = mix(warmed, baseRgb, foliage);
  const fresnel = pow(normalView.dot(positionViewDirection).abs().clamp(0, 1).oneMinus(), float(spec.rim.power));
  return graded.add(RIM_COLOR.mul(fresnel).mul(spec.rim.strength));
}

function resolveOwnerColorNode(mesh: Mesh & { instanceColor?: unknown }) {
  if (mesh.instanceColor) return instanceColor;
  if (mesh.userData[OWNER_CLOTH_COLOR] instanceof Color)
    return userData(OWNER_CLOTH_COLOR, "color") as unknown as typeof instanceColor;
  return null;
}

function tintArmour(rawRgb: typeof surfaceRgb, calibratedRgb: typeof surfaceRgb) {
  const { sat } = classifyMaterialMasks(rawRgb);
  const metal = smoothstep(0.2, 0.4, sat).oneMinus();
  return mix(
    calibratedRgb,
    calibratedRgb.mul(userData(ARMOUR_TINT, "color") as unknown as typeof instanceColor),
    metal,
  );
}

function applyTroopOwnershipCloth(
  rawRgb: typeof surfaceRgb,
  calibratedRgb: ReturnType<typeof buildCalibratedColorNode>,
  ownerColor: ReturnType<typeof resolveOwnerColorNode>,
) {
  if (!ownerColor) return calibratedRgb;
  const hi = max(rawRgb.r, max(rawRgb.g, rawRgb.b));
  const lo = min(rawRgb.r, min(rawRgb.g, rawRgb.b));
  const sat = hi.sub(lo).div(max(hi, float(0.0001)));
  const luma = dot(rawRgb, LUMA_WEIGHTS);
  const mask = spec.troop.clothMask;
  const clothMask = smoothstep(0.0, mask.redEdge, rawRgb.b.sub(rawRgb.r.mul(mask.blueOverRed)))
    .mul(smoothstep(0.0, mask.greenEdge, rawRgb.b.sub(rawRgb.g.mul(mask.blueOverGreen))))
    .mul(smoothstep(mask.saturationFrom, mask.saturationTo, sat));
  const shade = clamp(luma.mul(spec.troop.clothShadeScale).add(spec.troop.clothShadeFloor), float(0), float(1));
  return mix(calibratedRgb, ownerColor.mul(shade), clothMask);
}

function buildGroundContactAoNode() {
  const heightFactor = smoothstep(0, spec.ambientOcclusion.groundHeight, positionGeometry.y);
  return mix(float(spec.ambientOcclusion.groundMin), float(1), heightFactor);
}

function classifyMaterialMasks(baseRgb: typeof surfaceRgb) {
  const hi = max(baseRgb.r, max(baseRgb.g, baseRgb.b));
  const lo = min(baseRgb.r, min(baseRgb.g, baseRgb.b));
  const sat = hi.sub(lo).div(max(hi, float(0.0001)));
  const luma = dot(baseRgb, LUMA_WEIGHTS);
  const foliage = smoothstep(0.0, 0.015, baseRgb.g.sub(baseRgb.r.mul(0.96)))
    .mul(smoothstep(0.0, 0.02, baseRgb.g.sub(baseRgb.b.mul(1.15))))
    .mul(smoothstep(0.12, 0.28, sat));
  const gold = smoothstep(0.14, 0.28, luma)
    .mul(smoothstep(0.28, 0.45, sat))
    .mul(smoothstep(0.0, 0.05, baseRgb.r.sub(baseRgb.g.mul(1.04))))
    .mul(smoothstep(0.42, 0.28, baseRgb.b.div(max(baseRgb.g, float(0.0001)))));
  const wood = float(1)
    .sub(gold)
    .mul(smoothstep(0.0, 0.04, baseRgb.r.sub(baseRgb.g.mul(1.12))))
    .mul(smoothstep(0.0, 0.04, baseRgb.g.sub(baseRgb.b.mul(1.15))))
    .mul(smoothstep(0.18, 0.32, sat));
  const brightTrim = float(1)
    .sub(foliage)
    .mul(float(1).sub(gold))
    .mul(float(1).sub(wood))
    .mul(smoothstep(0.16, 0.32, luma))
    .mul(smoothstep(0.25, 0.1, sat));
  return { luma, sat, foliage, gold, wood, brightTrim };
}

function buildDerivedRoughnessNode(baseRgb: typeof surfaceRgb) {
  const { luma, foliage, gold, wood } = classifyMaterialMasks(baseRgb);
  const stoneRough = float(spec.roughness.stone).add(float(1).sub(luma.clamp(0, 1)).mul(0.12));
  const withWood = mix(stoneRough, float(spec.roughness.wood), wood);
  const withFoliage = mix(withWood, float(spec.roughness.foliage), foliage);
  const withGold = mix(withFoliage, float(spec.roughness.gold), gold);
  return clamp(withGold, float(spec.roughness.min), float(spec.roughness.max));
}

function buildDerivedMetalnessNode(baseRgb: typeof surfaceRgb) {
  const { gold, brightTrim } = classifyMaterialMasks(baseRgb);
  const accent = float(spec.metalness.stoneAccent).mul(brightTrim);
  const combined = mix(accent, float(spec.metalness.gold), gold);
  return clamp(combined, float(spec.metalness.min), float(spec.metalness.max));
}
