import type Node from "three/src/nodes/core/Node.js";
import { Color } from "three";
import { uniform, normalView, positionViewDirection, mix, normalWorld, smoothstep, vec3 } from "three/tsl";

import { KEY_LIGHT_STANDS_FROM_AIM } from "../effects/key-light";

type Rgb = Node<"vec3">;

const FORM = {
  lit: new Color(1.35, 1.25, 1.1),
  shaded: new Color(0.42, 0.48, 0.64),
  turnsFrom: -0.1,
  turnsTo: 0.6,
} as const;

const rgbOf = ({ r, g, b }: Color) => vec3(r, g, b);
const TOWARDS_KEY_LIGHT = vec3(...KEY_LIGHT_STANDS_FROM_AIM.clone().normalize().toArray());

export const underworldLight = uniform(0);
export const formInKeyLight = (paint: Rgb) => {
  const contour = normalView.dot(positionViewDirection).abs().oneMinus().clamp(0, 1);
  const bounce = vec3(0.6, 0.81, 1).mul(contour.mul(contour).mul(0.8).add(0.075)).mul(underworldLight);
  return paint
    .mul(
      mix(
        rgbOf(FORM.shaded),
        rgbOf(FORM.lit),
        smoothstep(FORM.turnsFrom, FORM.turnsTo, normalWorld.dot(TOWARDS_KEY_LIGHT)),
      ),
    )
    .add(bounce);
};
