import { aspectName, TroopType } from "@bibliothecadao/types";
import * as T from "three";

import {
  ClipTroopActor,
  loadClipTroopTemplate,
  type ClipTroopTemplate,
} from "@/three/characters/clip-troops/clip-troop-actor";
import { CLIP_TROOP_MODELS, TROOP_CLIPS } from "@/three/characters/clip-troops/clip-troop-models";
import { dressTroopInSkin } from "@/three/characters/clip-troops/clip-troop-skin";
import { loadAspectEmblem } from "@/three/structures/settlement-appearance";
import { ASPECT_HEX, SIDE_HEX } from "@/tokens";
import { ARMY_FACES, armyFaceName, type ArmyFace } from "@/ui/design-system/army-face";
import { openPictureRenderer } from "./picture-renderer";

interface FacePose {
  clip: string;
  at: number;
  turn: number;
  up: number;
  height: number;
  right: number;
  above: number;
}

const POSES: Record<TroopType, FacePose> = {
  [TroopType.Knight]: { clip: TROOP_CLIPS.rest, at: 0.4, turn: 10, up: 8, height: 0.9, right: -0.05, above: 0.34 },
  [TroopType.Archer]: { clip: TROOP_CLIPS.rest, at: 0.4, turn: 52, up: -12, height: 1.2, right: 0.12, above: 0.36 },
  [TroopType.Paladin]: {
    clip: TROOP_CLIPS.strike,
    at: 0.75,
    turn: -28,
    up: 4,
    height: 0.86,
    right: -0.17,
    above: 0.25,
  },
};

export interface NamedArmyFace {
  name: string;
  label: string;
  sources: readonly string[];
}

export const namedArmyFaces = (): readonly NamedArmyFace[] =>
  ARMY_FACES.map((face) => ({
    name: armyFaceName(face),
    label: [face.troop, face.skin?.paint, face.aspect === null ? "no Aspect" : aspectName(face.aspect)]
      .filter(Boolean)
      .join(", "),
    sources: [CLIP_TROOP_MODELS[face.troop].file, ...Object.values(face.skin?.textures ?? {})],
  }));

const EXPOSURE = 1.05;

export async function openArmyFaceStudio(pixels: number) {
  const renderer = await openPictureRenderer(pixels, EXPOSURE);
  const scene = new T.Scene();
  scene.add(...neutralLights());
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 40);

  return async (name: string, tried: Partial<FacePose> = {}): Promise<string> => {
    const face = ARMY_FACES.find((each) => armyFaceName(each) === name);
    if (!face) throw new Error(`No army wears the face ${name}`);
    const pose = { ...POSES[face.troop], ...tried };
    const template = await dressedTemplate(face);
    const actor = await armyActor(face, template);
    scene.add(actor.object);
    standAt(actor.object, template.clips, pose);
    frameHead(camera, actor.object, pose);
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
    renderer.render(scene, camera);
    const picture = fadedAtTheSides(renderer.domElement);
    actor.object.removeFromParent();
    actor.dispose();
    return picture;
  };
}

const SIDE_FADE = 0.12;

function fadedAtTheSides(drawn: HTMLCanvasElement): string {
  const { width, height } = drawn;
  const sheet = Object.assign(document.createElement("canvas"), { width, height });
  const pen = sheet.getContext("2d");
  if (!pen) throw new Error("The page draws no pictures");
  pen.drawImage(drawn, 0, 0);
  const fade = pen.createLinearGradient(0, 0, width, 0);
  fade.addColorStop(0, "transparent");
  fade.addColorStop(SIDE_FADE, "black");
  fade.addColorStop(1 - SIDE_FADE, "black");
  fade.addColorStop(1, "transparent");
  pen.globalCompositeOperation = "destination-in";
  pen.fillStyle = fade;
  pen.fillRect(0, 0, width, height);
  return sheet.toDataURL("image/png");
}

function neutralLights(): T.Object3D[] {
  const key = lightFrom(0xffecd4, 4.6, [-4.8, 9.6, 6.6]);
  const face = lightFrom(0xffeedd, 2.2, [1.5, 0.6, 12]);
  const rim = lightFrom(0xffffff, 3.2, [7.8, 5.1, -7.2]);
  const back = lightFrom(0xffffff, 2.4, [-8, 4, -6]);
  return [key, face, rim, back, new T.HemisphereLight(0xf3f6ff, 0x746955, 0.8)];
}

function lightFrom(color: number, intensity: number, [x, y, z]: [number, number, number]): T.DirectionalLight {
  const light = new T.DirectionalLight(color, intensity);
  light.position.set(x, y, z);
  return light;
}

async function dressedTemplate({ troop, skin }: ArmyFace): Promise<ClipTroopTemplate> {
  const plain = await loadClipTroopTemplate(CLIP_TROOP_MODELS[troop]);
  return skin ? dressTroopInSkin(plain, skin) : plain;
}

async function armyActor({ aspect, skin }: ArmyFace, template: ClipTroopTemplate): Promise<ClipTroopActor> {
  const actor = new ClipTroopActor(template);
  actor.dye(aspect === null ? SIDE_HEX.own : ASPECT_HEX[aspect]);
  actor.emblazon(aspect === null || skin ? null : ((await loadAspectEmblem(aspect)) ?? null));
  return actor;
}

function standAt(army: T.Object3D, clips: readonly T.AnimationClip[], { clip, at, turn }: FacePose): void {
  const pose = clips.find(({ name }) => name === clip);
  if (!pose) throw new Error(`The army has no ${clip} clip`);
  const mixer = new T.AnimationMixer(army);
  mixer.clipAction(pose).play();
  mixer.setTime(at);
  army.rotation.set(0, T.MathUtils.degToRad(turn), 0);
  army.updateWorldMatrix(true, true);
}

const RIDER_HEAD = "mixamorigHead";

function frameHead(camera: T.OrthographicCamera, army: T.Object3D, { up, height, right, above }: FacePose): void {
  const head = army.getObjectByName(RIDER_HEAD);
  if (!head) throw new Error("The army has no head to frame");
  const rise = T.MathUtils.degToRad(up);
  const aim = head.getWorldPosition(new T.Vector3()).add(new T.Vector3(right, 0, 0));
  camera.position.copy(aim).add(new T.Vector3(0, Math.sin(rise), Math.cos(rise)).multiplyScalar(20));
  camera.lookAt(aim);
  Object.assign(camera, { left: -height / 2, right: height / 2, top: above, bottom: above - height });
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
