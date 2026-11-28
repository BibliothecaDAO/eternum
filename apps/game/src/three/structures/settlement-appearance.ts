import brandPalette from "@/brand/palette.json";
import { ASPECT_HEX } from "@/tokens";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { aspects, catalogOrder, orders, type AspectId } from "@bibliothecadao/types";
import {
  CanvasTexture,
  SRGBColorSpace,
  LinearFilter,
  ImageLoader,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";
import { MaterialPool } from "../utils/material-pool";

export const SETTLEMENT_RELATIONSHIPS = {
  owned: { label: "Owned · green", color: "#438b46" },
  enemy: { label: "Not owned · red", color: "#aa3028" },
} as const;
export type SettlementRelationship = keyof typeof SETTLEMENT_RELATIONSHIPS;
export const SETTLEMENT_RELATIONSHIP_ORDER = Object.keys(SETTLEMENT_RELATIONSHIPS) as SettlementRelationship[];
export const VILLAGE_BANNER_ROWS = SETTLEMENT_RELATIONSHIP_ORDER.length + aspects.length;

const BANNER_TRIM_GOLD = brandPalette.brand["mark-gold"];
const BANNER_MEDALLION_DARK = "#17141c";
const BANNER_SHADE_DARK = "rgba(18, 14, 22, 0.24)";
const BANNER_TOP_SHADOW = "rgba(12, 10, 16, 0.32)";

export function resolveVillageAspectRow(aspect: AspectId): number {
  const index = aspects.findIndex((entry) => entry.id === aspect);
  if (index < 0) throw new Error(`Unknown aspect: ${aspect}`);
  return SETTLEMENT_RELATIONSHIP_ORDER.length + index;
}

export function resolveRealmBannerColor(orderId: number | undefined, aspect?: AspectId | null): string {
  if (orderId !== undefined) {
    const order = catalogOrder(orderId);
    if (order.aspect !== null) return ASPECT_HEX[order.aspect];
    if (aspect != null) return ASPECT_HEX[aspect];
    return order.color;
  }
  if (aspect != null) return ASPECT_HEX[aspect];
  return orders[0]!.color;
}

/** Relationship cloth is isolated from pooled materials; the model owns its clones. */
export class SettlementAppearance {
  private readonly cloth: MeshStandardMaterial[] = [];
  private readonly banners = new Set<MeshStandardMaterial>();
  private bannerTexture: CanvasTexture | null = null;
  private readonly isRealm: boolean;
  private artwork?: HTMLImageElement;
  private revision = 0;
  private disposed = false;

  constructor(source: Object3D, instances: readonly Mesh[]) {
    const surfaces = new Map<string, boolean>();
    let isRealm = false;
    source.traverse((node) => {
      if (node instanceof Mesh && (node.userData.relationshipCloth || node.userData.orderCloth)) {
        isRealm ||= Boolean(node.userData.orderCloth);
        surfaces.set(
          node.geometry.uuid,
          node.userData.relationshipCloth === "banner" || node.userData.orderCloth === "banner",
        );
      }
    });
    this.isRealm = isRealm;
    const pool = MaterialPool.getInstance();
    for (const instance of instances) {
      if (!surfaces.has(instance.geometry.uuid)) continue;
      if (!(instance.material instanceof MeshStandardMaterial))
        throw new Error("Settlement cloth requires a standard material");
      const original = instance.material;
      const material = original.clone();
      instance.material = material;
      if (pool.isManagedMaterial(original)) pool.releaseMaterial(original);
      else original.dispose();
      this.cloth.push(material);
      if (surfaces.get(instance.geometry.uuid)) this.banners.add(material);
    }
  }

  setRelationship(relationship: SettlementRelationship): void {
    if (this.isRealm) throw new Error("Only non-realm settlements take relationship cloth");
    const appearance = SETTLEMENT_RELATIONSHIPS[relationship];
    if (!appearance) throw new Error(`Unknown settlement relationship: ${relationship}`);
    if (this.disposed) return;
    this.paintCloth(appearance.color);
  }

  async setOrder(orderId: number | undefined, aspect?: AspectId | null): Promise<void> {
    if (this.disposed) return;
    const revision = ++this.revision;
    this.artwork = undefined;
    const spec = resolveRealmBannerSpec(orderId, aspect);
    this.paintCloth(spec.color);
    if (spec.artworkOrderIndex === null) return;
    const artwork = (await loadOrderArtwork())[spec.artworkOrderIndex];
    if (this.disposed || revision !== this.revision) return;
    this.artwork = artwork;
    this.paintCloth(spec.color);
  }

  private paintCloth(color: string): void {
    for (const material of this.cloth) material.color.set(color);
    if (this.banners.size === 0) return;
    this.bannerTexture ??= createBannerTexture();
    if (this.isRealm) paintOrderBanner(this.bannerTexture, color, this.artwork);
    else paintVillageBanner(this.bannerTexture, color);
    this.applyBannerTexture();
  }

  private applyBannerTexture(): void {
    for (const material of this.banners) {
      material.color.set("#ffffff");
      material.map = this.bannerTexture;
      material.needsUpdate = true;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.revision++;
    this.bannerTexture?.dispose();
    this.bannerTexture = null;
    this.banners.clear();
    this.cloth.length = 0;
  }
}

function createBannerTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const texture = new CanvasTexture(canvas);
  texture.name = "Camp horned helmet imprint";
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  return texture;
}

function paintVillageBanner(texture: CanvasTexture, color: string): void {
  const canvas = texture.image as HTMLCanvasElement;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Village banner canvas is unavailable");
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#f3e5c7";
  drawCampHelmet(context);
  context.fillStyle = color;
  // Eye openings and the open lower face reveal the relationship-colored cloth.
  for (const side of [-1, 1]) {
    drawStampPolygon(context, [
      [128 + side * 14, 212],
      [128 + side * 47, 204],
      [128 + side * 43, 226],
      [128 + side * 18, 232],
    ]);
    context.fillRect(side < 0 ? 75 : 139, 188, 42, 5);
  }
  drawStampPolygon(context, [
    [80, 259],
    [114, 244],
    [114, 282],
    [80, 282],
  ]);
  drawStampPolygon(context, [
    [142, 244],
    [176, 259],
    [176, 282],
    [142, 282],
  ]);
  texture.needsUpdate = true;
}

function drawCampHelmet(context: CanvasRenderingContext2D): void {
  for (const side of [-1, 1]) {
    context.beginPath();
    context.moveTo(128 + side * 53, 173);
    context.bezierCurveTo(128 + side * 99, 151, 128 + side * 114, 95, 128 + side * 85, 62);
    context.bezierCurveTo(128 + side * 94, 108, 128 + side * 63, 119, 128 + side * 42, 133);
    context.closePath();
    context.fill();
  }
  context.beginPath();
  context.moveTo(61, 195);
  context.bezierCurveTo(61, 148, 86, 119, 128, 111);
  context.bezierCurveTo(170, 119, 195, 148, 195, 195);
  context.lineTo(188, 255);
  context.lineTo(143, 278);
  context.lineTo(128, 296);
  context.lineTo(113, 278);
  context.lineTo(68, 255);
  context.closePath();
  context.fill();
}

function paintOrderBanner(texture: CanvasTexture, color: string, artwork?: HTMLImageElement): void {
  const canvas = texture.image as HTMLCanvasElement;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Realm banner canvas is unavailable");
  context.clearRect(0, 0, 256, 512);
  context.globalCompositeOperation = "source-over";

  context.fillStyle = color;
  context.fillRect(0, 0, 256, 512);

  context.fillStyle = BANNER_TOP_SHADOW;
  context.fillRect(0, 0, 256, 28);
  context.fillStyle = BANNER_SHADE_DARK;
  context.fillRect(0, 0, 18, 512);
  context.fillRect(238, 0, 18, 512);
  context.fillRect(0, 444, 256, 68);

  context.fillStyle = BANNER_TRIM_GOLD;
  context.fillRect(14, 24, 228, 8);
  context.fillRect(14, 24, 8, 434);
  context.fillRect(234, 24, 8, 434);
  context.fillRect(14, 450, 228, 8);

  if (artwork) {
    drawOrderMedallion(context);
    const scale = 152 / Math.max(artwork.width, artwork.height);
    const width = artwork.width * scale;
    const height = artwork.height * scale;
    context.drawImage(artwork, (256 - width) / 2, 224 - height / 2, width, height);
  }

  texture.name = "Realm order heraldry";
  texture.needsUpdate = true;
}

function drawOrderMedallion(context: CanvasRenderingContext2D): void {
  const drawHex = (radius: number, fill: string) => {
    context.fillStyle = fill;
    context.beginPath();
    for (let corner = 0; corner < 6; corner++) {
      const angle = Math.PI / 2 - (corner * Math.PI) / 3;
      const px = 128 + Math.cos(angle) * radius;
      const py = 224 - Math.sin(angle) * radius;
      if (corner === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
  };
  drawHex(96, BANNER_TRIM_GOLD);
  drawHex(87, BANNER_MEDALLION_DARK);
}

function drawStampPolygon(context: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
  context.fill();
}

/** Two fixed atlas rows keep each instanced village's cloth and emblem independent. */
export function createVillageBannerAtlas(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512 * VILLAGE_BANNER_ROWS;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Village banner atlas canvas is unavailable");
  const stamp = createBannerTexture();
  for (const [row, relationship] of SETTLEMENT_RELATIONSHIP_ORDER.entries()) {
    paintVillageBanner(stamp, SETTLEMENT_RELATIONSHIPS[relationship].color);
    context.drawImage(stamp.image as HTMLCanvasElement, 0, row * 512);
  }
  for (const aspect of aspects) {
    paintVillageBanner(stamp, ASPECT_HEX[aspect.id]);
    context.drawImage(stamp.image as HTMLCanvasElement, 0, resolveVillageAspectRow(aspect.id) * 512);
  }
  stamp.dispose();
  const atlas = new CanvasTexture(canvas);
  atlas.name = "Village relationship banners";
  atlas.colorSpace = SRGBColorSpace;
  atlas.flipY = false;
  atlas.generateMipmaps = false;
  atlas.minFilter = LinearFilter;
  return atlas;
}

export function resolveSettlementRelationship(isMine: boolean): SettlementRelationship {
  return isMine ? "owned" : "enemy";
}

export const REALM_ATLAS_COLUMNS = 4;
export const REALM_BANNER_TILE = { width: 128, height: 256 } as const;
const REALM_GODS_ASPECT_OFFSET = orders.length;
const REALM_UNMARKED_ASPECT_OFFSET = orders.length + aspects.length;
const REALM_NEUTRAL_ROW = orders.length + aspects.length * 2;
export const REALM_ATLAS_ROWS = Math.ceil((REALM_NEUTRAL_ROW + 1) / REALM_ATLAS_COLUMNS);
const orderRows = new Map(orders.map((order, index) => [order.orderId, index]));
const aspectRows = new Map(aspects.map((aspect, index) => [aspect.id, index]));
let orderArtwork: Promise<HTMLImageElement[]> | undefined;
let aspectArtwork: Promise<HTMLImageElement[]> | undefined;

interface RealmBannerSpec {
  readonly row: number;
  readonly color: string;
  readonly artworkOrderIndex: number | null;
}

function resolveOrderRow(orderId: number): number {
  const row = orderRows.get(orderId);
  if (row === undefined) throw new Error(`Unknown realm order: ${orderId}`);
  return row;
}

function resolveRealmBannerSpec(orderId: number | undefined, aspect?: AspectId | null): RealmBannerSpec {
  if (orderId !== undefined) {
    const orderIndex = resolveOrderRow(orderId);
    const color = resolveRealmBannerColor(orderId, aspect);
    if (orderId === 0 && aspect != null) {
      const aspectIndex = aspectRows.get(aspect);
      if (aspectIndex !== undefined) {
        return { row: REALM_GODS_ASPECT_OFFSET + aspectIndex, color, artworkOrderIndex: orderIndex };
      }
    }
    return { row: orderIndex, color, artworkOrderIndex: orderIndex };
  }
  if (aspect != null) {
    const aspectIndex = aspectRows.get(aspect);
    if (aspectIndex !== undefined) {
      return { row: REALM_UNMARKED_ASPECT_OFFSET + aspectIndex, color: ASPECT_HEX[aspect], artworkOrderIndex: null };
    }
  }
  return { row: REALM_NEUTRAL_ROW, color: resolveRealmBannerColor(undefined), artworkOrderIndex: null };
}

export function resolveRealmBannerRow(orderId: number | undefined, aspect?: AspectId | null): number {
  return resolveRealmBannerSpec(orderId, aspect).row;
}

function allRealmBannerSpecs(): RealmBannerSpec[] {
  return [
    ...orders.map((order) => resolveRealmBannerSpec(order.orderId)),
    ...aspects.map((aspect) => resolveRealmBannerSpec(0, aspect.id)),
    ...aspects.map((aspect) => resolveRealmBannerSpec(undefined, aspect.id)),
    resolveRealmBannerSpec(undefined),
  ];
}

function drawRealmAtlasTile(
  context: CanvasRenderingContext2D,
  stamp: CanvasTexture,
  row: number,
  color: string,
  artwork?: HTMLImageElement,
): void {
  paintOrderBanner(stamp, color, artwork);
  context.drawImage(
    stamp.image as HTMLCanvasElement,
    (row % REALM_ATLAS_COLUMNS) * REALM_BANNER_TILE.width,
    Math.floor(row / REALM_ATLAS_COLUMNS) * REALM_BANNER_TILE.height,
    REALM_BANNER_TILE.width,
    REALM_BANNER_TILE.height,
  );
}

export function createRealmBannerAtlas(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = REALM_ATLAS_COLUMNS * REALM_BANNER_TILE.width;
  canvas.height = REALM_ATLAS_ROWS * REALM_BANNER_TILE.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Realm banner atlas canvas is unavailable");
  const stamp = createBannerTexture();
  for (const spec of allRealmBannerSpecs()) {
    drawRealmAtlasTile(context, stamp, spec.row, spec.color);
  }
  stamp.dispose();
  const atlas = new CanvasTexture(canvas);
  atlas.name = "Realm order banners";
  atlas.colorSpace = SRGBColorSpace;
  atlas.flipY = false;
  atlas.generateMipmaps = false;
  atlas.minFilter = LinearFilter;
  return atlas;
}

export function loadOrderArtwork(): Promise<HTMLImageElement[]> {
  return (orderArtwork ??= Promise.all(
    orders.map((order) => new ImageLoader().loadAsync(iconUrl(orderMeaning(order.orderId), 256))),
  ).catch((error) => {
    orderArtwork = undefined;
    throw error;
  }));
}

export async function loadOrderEmblem(orderId: number): Promise<HTMLImageElement | undefined> {
  const row = orderRows.get(orderId);
  return row === undefined ? undefined : (await loadOrderArtwork())[row];
}

function loadAspectArtwork(): Promise<HTMLImageElement[]> {
  return (aspectArtwork ??= Promise.all(
    aspects.map((aspect) => new ImageLoader().loadAsync(iconUrl(aspectMeaning(aspect.id), 256))),
  ).catch((error) => {
    aspectArtwork = undefined;
    throw error;
  }));
}

export async function loadAspectEmblem(aspect: AspectId): Promise<HTMLImageElement | undefined> {
  const row = aspectRows.get(aspect);
  return row === undefined ? undefined : (await loadAspectArtwork())[row];
}

export async function prepareRealmBannerAtlas(atlas: CanvasTexture): Promise<void> {
  const images = await loadOrderArtwork();
  const canvas = atlas.image as HTMLCanvasElement;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Realm banner atlas canvas is unavailable");
  const stamp = createBannerTexture();
  for (const spec of allRealmBannerSpecs()) {
    drawRealmAtlasTile(
      context,
      stamp,
      spec.row,
      spec.color,
      spec.artworkOrderIndex !== null ? images[spec.artworkOrderIndex] : undefined,
    );
  }
  stamp.dispose();
  atlas.needsUpdate = true;
}
