import {
  AnimationClip,
  Group,
  Mesh,
  MeshBasicMaterial,
  NumberKeyframeTrack,
  Object3D,
  PlaneGeometry,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
} from "three";
import type { ClipTroopTemplate } from "./clip-troop-actor";

export const FAKE_CLIP_SECONDS = 1;
const FAKE_STRIKE_RELEASE_SECONDS = 0.15;

export function fakeClipTroopTemplate(
  clipNames: string[],
  headgear: string[] = [],
  withShield = false,
): ClipTroopTemplate {
  const scene = new Group();
  if (withShield) scene.add(shieldLogoPlate());
  const strikes = clipNames.some((name) => name.startsWith("attack"));
  ["body", ...(strikes ? ["mixamorigRightHand"] : []), ...headgear].forEach((name) => {
    const part = new Object3D();
    part.name = name;
    scene.add(part);
  });
  return {
    scene,
    clips: clipNames.map((name, index) => fakeClip(name, index + 1)),
    model: { file: "troop.glb", worldScale: 0.5, contactShadowWidth: 1 },
    dispose: () => {},
  };
}

function fakeClip(name: string, bodyX: number): AnimationClip {
  const track = new NumberKeyframeTrack("body.position[x]", [0, FAKE_CLIP_SECONDS], [bodyX, bodyX]);
  const tracks = name.startsWith("attack") ? [track, strikingHand()] : [track];
  return new AnimationClip(name, FAKE_CLIP_SECONDS, tracks);
}

function strikingHand(): QuaternionKeyframeTrack {
  const turned = (degrees: number) =>
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180).toArray();
  const swingAt = [0, FAKE_STRIKE_RELEASE_SECONDS - 0.05, FAKE_STRIKE_RELEASE_SECONDS + 0.05, FAKE_CLIP_SECONDS];
  return new QuaternionKeyframeTrack("mixamorigRightHand.quaternion", swingAt, [0, 5, 95, 100].flatMap(turned));
}

function shieldLogoPlate(): Mesh {
  const plate = new Mesh(new PlaneGeometry(), new MeshBasicMaterial());
  plate.name = "shield_logo";
  return plate;
}
