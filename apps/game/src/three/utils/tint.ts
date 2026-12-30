import { Color } from "three";
import { uniform } from "three/tsl";

export const tint = (hex: string, strength = 1) => uniform(new Color(hex).multiplyScalar(strength));
