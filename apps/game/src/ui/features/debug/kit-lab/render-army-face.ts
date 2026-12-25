import { aspectName, catalogOrder } from "@bibliothecadao/types";
import * as T from "three";

import {
  ClipTroopActor,
  loadClipTroopTemplate,
  type ClipTroopTemplate,
} from "@/three/characters/clip-troops/clip-troop-actor";
import { CLIP_TROOP_MODELS } from "@/three/characters/clip-troops/clip-troop-models";
import { dressTroopInSkin } from "@/three/characters/clip-troops/clip-troop-skin";
import { loadOrderEmblem } from "@/three/structures/settlement-appearance";
import { ARMY_FACES, armyFaceName, type ArmyFace } from "@/ui/design-system/army-face";
import { ARMY_FACE_LIGHT, armyFaceRecipe, type FacePose } from "./army-face-recipe";
import { openPictureRenderer } from "./picture-renderer";

const allegianceLabel = ({ order, aspect }: ArmyFace): string => {
  if (order !== null) return catalogOrder(order).fullOrderName;
  return aspect === null ? "no Aspect" : aspectName(aspect);
};

export const namedArmyFaces = () =>
  ARMY_FACES.map((face) => ({
    name: armyFaceName(face),
    label: [face.troop, face.skin?.paint, allegianceLabel(face)].filter(Boolean).join(", "),
    ...armyFaceRecipe(face),
  }));

export async function openArmyFaceStudio(pixels: number) {
  const renderer = await openPictureRenderer(pixels);
  const scene = new T.Scene();
  scene.add(...mapLights());
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 40);

  return async (name: string, tried: Partial<FacePose> = {}): Promise<string> => {
    const face = ARMY_FACES.find((each) => armyFaceName(each) === name);
    if (!face) throw new Error(`No army wears the face ${name}`);
    const pose = { ...armyFaceRecipe(face).pose, ...tried };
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

const SEEN_FROM_THE_FRONT = { sunFrom: [-3, 2, 10], sun: 1.5, sky: 2 } as const;

function mapLights(): T.Object3D[] {
  const sun = new T.DirectionalLight(ARMY_FACE_LIGHT.sunColor, ARMY_FACE_LIGHT.sunIntensity * SEEN_FROM_THE_FRONT.sun);
  sun.position.set(...SEEN_FROM_THE_FRONT.sunFrom);
  return [
    sun,
    new T.HemisphereLight(
      ARMY_FACE_LIGHT.skyColor,
      ARMY_FACE_LIGHT.groundColor,
      ARMY_FACE_LIGHT.hemisphereIntensity * SEEN_FROM_THE_FRONT.sky,
    ),
    new T.AmbientLight(ARMY_FACE_LIGHT.ambientColor, ARMY_FACE_LIGHT.ambientIntensity),
  ];
}

async function dressedTemplate({ troop, skin }: ArmyFace): Promise<ClipTroopTemplate> {
  const plain = await loadClipTroopTemplate(CLIP_TROOP_MODELS[troop]);
  return skin ? dressTroopInSkin(plain, skin) : plain;
}

async function armyActor(face: ArmyFace, template: ClipTroopTemplate): Promise<ClipTroopActor> {
  const actor = new ClipTroopActor(template);
  actor.dye(armyFaceRecipe(face).dye);
  actor.emblazon(face.order === null ? null : ((await loadOrderEmblem(face.order)) ?? null));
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
