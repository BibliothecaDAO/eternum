import { AnimationClip, Group, Mesh, MeshBasicMaterial, NumberKeyframeTrack, Object3D, PlaneGeometry } from "three";
import type { ClipTroopTemplate } from "./clip-troop-actor";

export const FAKE_CLIP_SECONDS = 1;

/**
 * A troop template for tests, with no file behind it: the named head pieces, and a body each clip holds at its own
 * place along x (the first clip at 1, the second at 2), so a test reads which clip a troop plays from where its body is.
 * With a shield, it carries the square a troop file lays its shield's logo on.
 */
export function fakeClipTroopTemplate(
  clipNames: string[],
  headgear: string[] = [],
  withShield = false,
): ClipTroopTemplate {
  const scene = new Group();
  if (withShield) scene.add(shieldLogoPlate());
  ["body", ...headgear].forEach((name) => {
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
  return new AnimationClip(name, FAKE_CLIP_SECONDS, [track]);
}

function shieldLogoPlate(): Mesh {
  const plate = new Mesh(new PlaneGeometry(), new MeshBasicMaterial());
  plate.name = "shield_logo";
  return plate;
}
