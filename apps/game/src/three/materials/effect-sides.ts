import { DoubleSide } from "three";

export const VOLUME_EFFECT = {
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
} as const;

export const FLAT_EFFECT = { ...VOLUME_EFFECT, forceSinglePass: true } as const;
