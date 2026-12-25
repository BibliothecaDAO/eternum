import type Node from "three/src/nodes/core/Node.js";
import { Color } from "three";
import { mix, normalWorld, smoothstep, vec3 } from "three/tsl";

import { KEY_LIGHT_STANDS_FROM_AIM } from "../effects/key-light";

type Rgb = Node<"vec3">;

const FORM = {
  lit: new Color(1.35, 1.25, 1.1),
  shaded: new Color(0.42, 0.48, 0.64),
  turnsFrom: -0.1,
  turnsTo: 0.6,
} as const;

export const rgbOf = ({ r, g, b }: Color) => vec3(r, g, b);
const TOWARDS_KEY_LIGHT = vec3(...KEY_LIGHT_STANDS_FROM_AIM.clone().normalize().toArray());

export const formInKeyLight = (paint: Rgb) =>
  paint.mul(
    mix(
      rgbOf(FORM.shaded),
      rgbOf(FORM.lit),
      smoothstep(FORM.turnsFrom, FORM.turnsTo, normalWorld.dot(TOWARDS_KEY_LIGHT)),
    ),
  );
