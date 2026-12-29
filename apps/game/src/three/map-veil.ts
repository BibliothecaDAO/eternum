import { MathUtils } from "three";

const clear = () => 0;
let opacity = clear;

export async function coverMap(to: number, ms: number): Promise<void> {
  const from = opacity();
  const start = performance.now();
  const move =
    ms === 0 ? () => to : () => MathUtils.lerp(from, to, MathUtils.smoothstep(performance.now() - start, 0, ms));
  opacity = move;
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
  if (opacity === move) opacity = to === 0 ? clear : () => to;
}

export const mapCover = () => opacity();

export const mapIsClear = () => opacity === clear;
