import { darkInView } from "../terrain/map-rings";
import {
  loadTroopShieldEmblem,
  resolveTroopHeraldry,
  troopShieldEmblemKey,
  type TroopHeraldry,
  type TroopShieldEmblem,
} from "../characters/clip-troops/troop-heraldry";
import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  ShapeGeometry,
  Shape,
  type Material,
  type Object3D,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  TorusGeometry,
  Vector3,
} from "three";
import {
  mix,
  normalView,
  color,
  Discard,
  mx_fractal_noise_float,
  mx_noise_float,
  float,
  Fn,
  output,
  positionView,
  positionWorld,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from "three/tsl";
import { SIDE_HEX } from "@/tokens";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type NodeMaterial } from "three/webgpu";

import { SHIELD_LOGO_NODE } from "../characters/clip-troops/shield-logo";
import { ClipTroopActor, loadClipTroopTemplate } from "../characters/clip-troops/clip-troop-actor";
import { dressPortraitInSkin } from "../characters/clip-troops/portrait-skin";
import { CLIP_TROOP_MODELS, PORTRAIT, portraitOf } from "../characters/clip-troops/clip-troop-models";

import { isTripoTroopNodeMaterial } from "../materials/tripo-model-material";
import { disposeSceneTemplates } from "../utils/scene-templates";
import { releaseDrawnObject } from "../utils/release-drawn-object";
import { HUD_SEATS, type HudStageView } from "./hud-stage-view";
type StagedArmy = NonNullable<HudStageView["slots"][number]>;
const { shield: SHIELD } = HUD_SEATS;
const FAR = 1700;
const GOLD = "#e8ae45";
const screenTone = () => output.rgb.mul(1.12).div(output.rgb.mul(0.22).add(1)).clamp(0, 1);
const onScreen = <Drawn extends NodeMaterial>(material: Drawn): Drawn => {
  material.outputNode = vec4(screenTone(), output.a);
  return material;
};

const bustWindow = () => ({ floor: uniform(0), middle: uniform(0), tired: uniform(0) });
function paintBust(figure: Group, { floor, middle, tired }: ReturnType<typeof bustWindow>) {
  const worn = new Map<Material, Material>();
  const paint = (material: Material) => {
    if (!isTripoTroopNodeMaterial(material)) return material;
    const prior = worn.get(material);
    if (prior) return prior;
    const own = material.clone();
    if (own.transparent) {
      own.forceSinglePass = true;
      own.userData.ownershipCloth = false;
    }
    own.outputNode = Fn(() => {
      const seen = positionView.xy.div(positionView.z.negate()).mul(FAR);
      const up = seen.y.sub(floor);
      Discard(
        up.lessThan(0).or(up.greaterThan(PORTRAIT.height)).or(seen.x.sub(middle).abs().greaterThan(PORTRAIT.halfWidth)),
      );
      const lit = screenTone().toVar();
      const grey = lit.r.mul(0.3).add(lit.g.mul(0.59)).add(lit.b.mul(0.11)).mul(0.4).add(0.045);
      const rim = normalView.z.abs().oneMinus().pow(4).mul(0.7);
      const dim = vec3(0.94, 0.96, 1.06)
        .mul(grey)
        .add(vec3(0.86, 0.88, 1).mul(rim))
        .clamp(0, 1);
      return vec4(mix(lit, dim, tired), output.a);
    })();
    worn.set(material, own);
    return own;
  };
  figure.traverse((part) => {
    if (part instanceof Mesh)
      part.material = Array.isArray(part.material) ? part.material.map(paint) : paint(part.material);
  });
  return () => worn.forEach((material) => material.dispose());
}
const standsFlat = (
  part: Object3D,
  [x, y]: readonly [number, number],
  z: number,
  eye: Vector3,
  from: Vector3,
): void => {
  const nearer = z / FAR;
  part.position.set(x + (eye.x - from.x - x) * nearer, y + (eye.y - from.y - y) * nearer, z);
};

const box = (wide: number, tall: number, deep: number, material: MeshStandardNodeMaterial) =>
  new Mesh(new BoxGeometry(wide, tall, deep), material);

const glowPlane = (tone: string, strength: number, size: readonly [number, number]) => {
  const power = uniform(strength);
  const ink = uniform(new Color(tone));
  const material = onScreen(
    new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }),
  );
  const near = smoothstep(0.5, 0, uv().sub(0.5).length());
  material.colorNode = ink;
  material.opacityNode = near.mul(near).mul(power);
  return { mesh: new Mesh(new PlaneGeometry(...size), material), power, ink };
};

const shadeOf = (wide: number, tall: number, strength: number) => {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const near = smoothstep(0.5, 0.08, uv().sub(0.5).length());
  material.colorNode = mix(vec3(0.02, 0.014, 0.045), vec3(0.001), darkInView);
  material.opacityNode = near.mul(float(strength));
  const shade = new Mesh(new PlaneGeometry(wide, tall), material);
  shade.renderOrder = -10;
  return shade;
};

const cutPlate = (wide: number, tall: number, cut: number, foot = cut): Shape => {
  const [x, y] = [wide / 2, tall / 2];
  const shape = new Shape();
  shape
    .moveTo(-x + cut, y)
    .lineTo(x - cut, y)
    .lineTo(x, y - cut)
    .lineTo(x, -y + foot)
    .lineTo(x - foot, -y)
    .lineTo(-x + foot, -y)
    .lineTo(-x, -y + foot)
    .lineTo(-x, y - cut)
    .closePath();
  return shape;
};

const shieldShape = (wide: number, tall: number): Shape => {
  const [x, y] = [wide / 2, tall / 2];
  const shape = new Shape();
  shape
    .moveTo(-x + 9, y)
    .lineTo(x - 9, y)
    .lineTo(x, y - 9)
    .lineTo(x, -y + 11)
    .lineTo(0, -y)
    .lineTo(-x, -y + 11)
    .lineTo(-x, y - 9)
    .closePath();
  return shape;
};

const hexShape = (radius: number): Shape => {
  const shape = new Shape();
  const at = (corner: number) =>
    [Math.cos((corner * Math.PI) / 3) * radius, Math.sin((corner * Math.PI) / 3) * radius] as const;
  shape.moveTo(...at(0));
  for (let corner = 1; corner < 6; corner++) shape.lineTo(...at(corner));
  shape.closePath();
  return shape;
};

const solid = (shape: Shape, deep: number, material: Material): Mesh =>
  new Mesh(
    new ExtrudeGeometry(shape, {
      depth: deep,
      bevelEnabled: true,
      bevelSize: 1.6,
      bevelThickness: 1.6,
      bevelSegments: 2,
    }),
    material,
  );

const stoneSkin = (tone: string) => {
  const stone = new MeshStandardNodeMaterial({ roughness: 0.82 });
  const grain = mx_fractal_noise_float(positionWorld.mul(0.055), 3).mul(0.34);
  const stroke = mx_noise_float(positionWorld.mul(vec3(0.02, 0.09, 0.05))).mul(0.26);
  stone.colorNode = color(tone).mul(grain.add(stroke).add(1).clamp(0.55, 1.5));
  return onScreen(stone);
};
const goldSkin = () =>
  onScreen(new MeshStandardNodeMaterial({ color: GOLD, roughness: 0.35, metalness: 0.55, emissive: "#6a3f08" }));
class Shield {
  readonly group = new Group();
  private readonly block = new Group();
  private readonly empty = new Group();
  private readonly gold = goldSkin();
  private readonly beam = glowPlane("#ffb545", 0, [170, 150]);
  private readonly bust = bustWindow();
  private readonly from = new Vector3();
  private readonly front: readonly { part: Mesh; at: readonly [number, number]; z: number }[];
  private actor: ClipTroopActor | null = null;
  private army: StagedArmy | null = null;
  private lift = 0;

  constructor() {
    const { wide, tall } = SHIELD;
    const rim = solid(shieldShape(wide, tall), 5, this.gold);
    const face = solid(shieldShape(wide - 7, tall - 7), 5, stoneSkin("#3b3549"));
    const lip = solid(shieldShape(wide - 8, 36), 5, stoneSkin("#1c1826"));
    const line = box(wide - 6, 2.5, 4, this.gold);
    this.front = [
      { part: rim, at: [0, 0], z: -14 },
      { part: face, at: [0, 0], z: -11 },
      { part: lip, at: [0, -16.5], z: 44 },
      { part: line, at: [0, 2.5], z: 50 },
    ];
    const shadow = shadeOf(130, 40, 0.75);
    shadow.position.set(0, -tall / 2 - 2, -60);
    this.beam.mesh.position.z = -40;
    this.block.add(this.beam.mesh, rim, face, lip, line);
    const outline = shieldShape(wide, tall);
    outline.holes.push(shieldShape(wide - 4, tall - 4));
    const edge = solid(outline, 1, stoneSkin("#ab9c89"));
    const shade = stoneSkin("#100d18");
    shade.transparent = true;
    shade.opacity = 0.45;
    const inset = new Mesh(new ShapeGeometry(shieldShape(wide - 5, tall - 5)), shade);
    this.empty.add(edge, inset);
    this.group.add(shadow, this.block, this.empty);
  }
  private cloth = "";
  private crestKey = "";
  private release?: () => void;
  private version = 0;

  hold(army: StagedArmy | null, { clothColor: cloth, shieldEmblem }: TroopHeraldry) {
    const before = this.army;
    this.army = army;
    this.cloth = cloth;
    this.bust.tired.value = army?.tired ? 1 : 0;
    this.block.visible = !!army;
    this.empty.visible = !army;
    const crestKey = troopShieldEmblemKey(shieldEmblem);
    if (before?.category !== army?.category || before?.skin !== army?.skin || crestKey !== this.crestKey) {
      this.crestKey = crestKey;
      this.clear();
      if (army) return this.load(army, this.version, shieldEmblem);
    }
    this.actor?.dye(cloth);
  }

  clear() {
    this.version++;
    this.release?.();
    this.release = undefined;
    this.actor = null;
  }

  private async load({ category, skin }: StagedArmy, version: number, crest: TroopShieldEmblem | undefined) {
    const model = CLIP_TROOP_MODELS[category];
    const plain = await loadClipTroopTemplate(model, "portrait");
    if (this.version !== version) return plain.dispose();
    const dressed =
      skin &&
      (await dressPortraitInSkin(plain, skin).catch((error: unknown) => {
        plain.dispose();
        throw error;
      }));
    const template = dressed ?? plain;
    const putAway = () => {
      dressed?.dispose();
      plain.dispose();
    };
    if (this.version !== version) return putAway();
    const actor = new ClipTroopActor(template);
    const removePaint = paintBust(actor.object, this.bust);
    this.release = () => {
      actor.dispose();
      removePaint();
      putAway();
    };
    const pose = portraitOf(model);
    actor.object.scale.setScalar(pose.scale);
    actor.object.position.set(0, pose.y, 6);
    actor.object.rotation.y = pose.yaw;
    actor.dye(this.cloth);
    this.actor = actor;
    this.block.add(actor.object);
    actor.emblazon(null);
    if (crest && actor.object.getObjectByName(SHIELD_LOGO_NODE)) {
      const art = await loadTroopShieldEmblem(crest);
      if (this.actor === actor) actor.emblazon(art ?? null);
    }
  }

  advance(seconds: number, eye: Vector3) {
    if (!this.army) return;
    const from = this.group.getWorldPosition(this.from);
    for (const { part, at, z } of this.front) standsFlat(part, at, z, eye, from);
    this.lift += ((this.army.selected ? 1 : 0) - this.lift) * Math.min(1, seconds * 9);
    this.block.position.y = this.lift * SHIELD.rise;
    this.beam.mesh.visible = this.lift > 0.001;
    this.beam.power.value = this.lift * 0.9;
    this.gold.emissiveIntensity = 1 + this.lift * 3;
    this.bust.middle.value = from.x - eye.x;
    this.bust.floor.value = from.y + this.block.position.y + PORTRAIT.floor - eye.y;
    this.actor?.setPlaybackRate(this.army.tired ? 0.35 : 1 + this.lift * 0.5);
    this.actor?.update(seconds);
  }
}
class Dial {
  readonly group = new Group();
  private readonly orb: Mesh;
  private readonly halo = glowPlane("#ffc45e", 0.5, [44, 44]);
  private readonly ember = uniform(new Color("#ffe39a"));
  private readonly tone = uniform(new Color("#ffb31f"));
  private readonly left = uniform(1);
  private readonly spent = onScreen(new MeshBasicNodeMaterial());
  private readonly path: Mesh;

  constructor(private readonly radius: number) {
    const face = new Mesh(new CylinderGeometry(radius - 2, radius - 2, 8, 64), stoneSkin("#17131f"));
    face.rotation.x = Math.PI / 2;
    face.position.z = -10;
    const rim = new Mesh(new TorusGeometry(radius, 1, 6, 64), goldSkin());
    const groove = new Mesh(new TorusGeometry(radius - 5, 0.7, 6, 64), stoneSkin("#57506a"));
    this.spent.colorNode = this.tone;
    const disc = onScreen(new MeshBasicNodeMaterial());
    disc.colorNode = this.ember;
    const sun = new Shape();
    sun.moveTo(14, 0);
    for (let i = 1; i <= 16; i++) {
      const angle = (i * Math.PI) / 8;
      const reach = i % 2 ? 6 : 14;
      sun.lineTo(reach * Math.cos(angle), reach * Math.sin(angle));
    }
    this.orb = new Mesh(new ShapeGeometry(sun), disc);
    this.orb.add(new Mesh(new TorusGeometry(7, 1, 6, 28), goldSkin()));
    this.path = new Mesh(new TorusGeometry(radius - 5, 1, 6, 96), this.spent);
    this.path.rotation.z = Math.PI / 2;
    this.path.position.z = 2;
    this.spent.maskNode = uv().x.lessThan(this.left);
    this.group.add(this.path, face, rim, groove, this.orb, this.halo.mesh);
  }

  turn(share: number, evening: number): void {
    const angle = Math.PI / 2 - share * Math.PI * 2;
    const reach = this.radius - 5;
    this.orb.position.set(Math.cos(angle) * reach, Math.sin(angle) * reach, 6);
    this.halo.mesh.position.set(this.orb.position.x, this.orb.position.y, -4);
    this.ember.value.set("#ffe39a").lerp(new Color("#ff7a3c"), evening);
    this.tone.value.set("#ffb31f").lerp(new Color("#ff5a24"), evening);
    this.halo.ink.value.set("#ffae3a").lerp(new Color("#ff4418"), evening);

    this.left.value = 1 - share;
  }
}
const sealOf = (): Group => {
  const seal = new Group();
  const rim = solid(
    cutPlate(38, 38, 8),
    4,
    onScreen(
      new MeshStandardNodeMaterial({
        color: new Color(GOLD).multiplyScalar(0.22),
        roughness: 0.75,
        emissive: GOLD,
        emissiveIntensity: 0.95,
      }),
    ),
  );
  const face = solid(cutPlate(30, 30, 6), 4, stoneSkin("#100d18"));
  face.position.z = 3;
  seal.add(rim, face);
  return seal;
};

const hexFrame = (radius: number): Group => {
  const ring = (outer: number, inner: number, deep: number, skin: Material) => {
    const shape = hexShape(outer);
    shape.holes.push(hexShape(inner));
    return solid(shape, deep, skin);
  };
  const frame = new Group();
  const back = solid(hexShape(radius), 2, stoneSkin("#17131f"));
  back.position.z = -12;
  const inner = ring(radius + 3, radius - 1, 8, goldSkin());
  inner.position.z = 4;
  const outer = ring(radius + 7, radius + 6, 8, goldSkin());
  outer.position.z = 2;
  frame.add(back, ring(radius + 6, radius, 6, stoneSkin("#54496a")), inner, outer);
  return frame;
};

export class HudStage {
  readonly name = "hud-stage";
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, 10, 6000);
  private readonly root = new Group();
  private readonly dial = new Dial(HUD_SEATS.dial.radius);
  private readonly quest = sealOf();
  private readonly map = hexFrame(HUD_SEATS.hex.radius);
  private readonly key = new DirectionalLight("#fff0d2", 3.4);
  private readonly shields: Shield[] = [];
  private readonly pending = new Set<Promise<void>>();
  private readonly left = shadeOf(980, 420, 0.8);
  private readonly top = shadeOf(760, 330, 0.72);
  private readonly right = shadeOf(820, 330, 0.8);
  private readonly foot = shadeOf(900, 260, 0.6);
  private readonly ground = shadeOf(620, 460, 0.6);
  private width = 0;
  private height = 0;
  private daylight = -1;
  private closed = false;

  constructor() {
    this.root.add(
      this.dial.group,
      this.quest,
      this.map,
      this.key,
      this.key.target,
      new AmbientLight("#a99fd6", 1.5),
      this.left,
      this.top,
      this.right,
      this.foot,
      this.ground,
    );
    this.scene.add(this.root);
  }

  prepare(view: HudStageView, width: number, height: number) {
    if (this.closed) throw new Error("Cannot reopen a disposed HUD");
    this.resize(width, height);
    this.dial.group.visible = !view.finished;
    this.quest.visible = view.quest;
    this.map.visible = this.ground.visible = view.onMap;
    this.turnSun(view.dayShare);
    this.arrangeArmies(view);
    return Promise.all(this.pending);
  }

  private arrangeArmies({ slots, aspect, order }: HudStageView) {
    const heraldry = resolveTroopHeraldry({ realmOrder: order, realmAspect: aspect, fallbackColor: SIDE_HEX.own });
    while (this.shields.length < slots.length) {
      const shield = new Shield();
      this.shields.push(shield);
      this.root.add(shield.group);
    }
    this.shields.forEach((shield, index) => {
      shield.group.visible = index < slots.length;
      shield.group.position.set(
        this.width / 2 + (index - (slots.length - 1) / 2) * SHIELD.pitch,
        -this.height + SHIELD.foot,
        0,
      );
      const loading = shield.hold(slots[index] ?? null, heraldry);
      if (loading) {
        this.pending.add(loading);
        const done = () => this.pending.delete(loading);
        void loading.then(done, done);
      }
    });
  }

  private resize(width: number, height: number) {
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.fov = (2 * Math.atan(height / 2 / FAR) * 180) / Math.PI;
    this.camera.position.set(width / 2, -height / 2, FAR);
    this.camera.updateProjectionMatrix();
    const { dial, quest, hex } = HUD_SEATS;
    const eye = this.camera.position;
    standsFlat(this.dial.group, [width / 2 + dial.at[0], -dial.at[1]], 22, eye, this.root.position);
    standsFlat(this.quest, [width / 2 + quest[0], -quest[1]], 16, eye, this.root.position);
    this.map.position.set(hex.at[0], -height + hex.at[1], 0);
    this.left.position.set(180, -40, -150);
    this.top.position.set(width / 2, -40, -150);
    this.right.position.set(width - 170, -20, -150);
    this.foot.position.set(width / 2, -height, -150);
    this.ground.position.set(110, -height + 60, -150);
  }

  private turnSun(share: number) {
    if (this.daylight === share) return;
    this.daylight = share;
    const evening = Math.max(0, (share - 0.72) / 0.28);
    this.dial.turn(share, evening);
    this.key.color.set("#fff0d2").lerp(new Color("#ff8a4c"), evening);
    this.key.intensity = 3.4 - evening * 1.9;
    this.key.position.set(-Math.cos(share * Math.PI) * 826, 500 + Math.sin(share * Math.PI) * 496, 900);
  }

  advance(seconds: number) {
    for (const shield of this.shields) shield.advance(Math.min(seconds, 0.1), this.camera.position);
  }

  async dispose() {
    if (!this.closed) {
      this.closed = true;
      for (const shield of this.shields) shield.clear();
      this.shields.length = 0;
      releaseDrawnObject(this.root);
      disposeSceneTemplates([this.root]);
      this.root.clear();
      this.scene.clear();
    }
    await Promise.allSettled(this.pending);
  }
}
