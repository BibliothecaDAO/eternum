import { DataTexture, DataUtils, HalfFloatType, LinearFilter, MirroredRepeatWrapping, RedFormat } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { mix, normalize, smoothstep, texture, vec2, vec3 } from "three/tsl";

import { MIST_COLORS } from "@/tokens";

interface CloudLight {
  raised: number;
  warmth: number;
  heart: { narrow: number; strength: number };
}

interface Cloud {
  thick: Node<"float">;
  folds: Node<"vec2">;
  behind: Node<"float">;
}

const NOISE = { pixels: 512, span: 16 } as const;
const { deep, body, lit, warm, heart } = MIST_COLORS.cloud;

let noisePicture: DataTexture | null = null;

const fraction = (value: number): number => value - Math.floor(value);
const quintic = (share: number): number => share ** 3 * (share * (share * 6 - 15) + 10);

const latticeValue = (() => {
  const known = new Map<number, number>();
  return (column: number, line: number): number => {
    const key = column * 4096 + line;
    const held = known.get(key);
    if (held !== undefined) return held;
    const x = fraction(column * 123.34);
    const y = fraction(line * 456.21);
    const mixed = x * (x + 45.32) + y * (y + 45.32);
    const value = fraction((x + mixed) * (y + mixed));
    known.set(key, value);
    return value;
  };
})();

const smoothNoise = (x: number, y: number): number => {
  const [column, line] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [quintic(x - column), quintic(y - line)];
  const above = latticeValue(column, line) * (1 - across) + latticeValue(column + 1, line) * across;
  const below = latticeValue(column, line + 1) * (1 - across) + latticeValue(column + 1, line + 1) * across;
  return above * (1 - down) + below * down;
};

const cloudyNoise = (atX: number, atY: number): number => {
  let [x, y, strength, sum] = [atX, atY, 0.5, 0];
  for (let octave = 0; octave < 5; octave += 1) {
    sum += strength * smoothNoise(x, y);
    [x, y] = [(0.8 * x - 0.6 * y) * 2.03 + 7.1, (0.6 * x + 0.8 * y) * 2.03 + 7.1];
    strength *= 0.46;
  }
  return sum;
};

const paintedNoise = (): DataTexture => {
  if (noisePicture) return noisePicture;
  const { pixels, span } = NOISE;
  const spotOf = (pixel: number) => ((pixel + 0.5) * span) / pixels - 1;
  const values = Uint16Array.from({ length: pixels * pixels }, (_, at) =>
    DataUtils.toHalfFloat(cloudyNoise(spotOf(at % pixels), spotOf(Math.floor(at / pixels)))),
  );
  noisePicture = new DataTexture(values, pixels, pixels, RedFormat, HalfFloatType);
  noisePicture.wrapS = noisePicture.wrapT = MirroredRepeatWrapping;
  noisePicture.minFilter = noisePicture.magFilter = LinearFilter;
  noisePicture.needsUpdate = true;
  return noisePicture;
};

export const cloudNoise = (at: Node<"vec2">): Node<"float"> => texture(paintedNoise(), at.add(1).div(NOISE.span)).r;

const foldedAt = (at: Node<"vec2">, seconds: Node<"float">): Omit<Cloud, "behind"> => {
  const bend = vec2(
    cloudNoise(at.add(vec2(0, seconds.mul(0.11)))),
    cloudNoise(at.add(vec2(5.2, 1.3)).sub(seconds.mul(0.09))),
  );
  const bent = at.add(bend.mul(1.35));
  const folds = vec2(
    cloudNoise(bent.add(vec2(1.7, 9.2)).add(seconds.mul(0.13))),
    cloudNoise(bent.add(vec2(8.3, 2.8)).sub(seconds.mul(0.1))),
  ).toVar();
  return { thick: cloudNoise(at.add(folds.mul(1.5))).toVar(), folds };
};

export const cloudAt = (at: Node<"vec2">, seconds: Node<"float">): Cloud => ({
  ...foldedAt(at, seconds),
  behind: foldedAt(at.add(normalize(vec2(-0.5, 0.9)).mul(0.15)), seconds).thick,
});

export const cloudBody = ({ thick }: Cloud): Node<"float"> => smoothstep(0.24, 0.7, thick);

export const cloudShade = (fromMiddle: Node<"vec2">, cloud: Cloud, light: CloudLight) => {
  const { thick, folds, behind } = cloud;
  const catches = thick.sub(behind).mul(4.6).add(0.46).clamp(0, 1);
  const mass = cloudBody(cloud);
  const raised = mix(
    mix(vec3(...deep), vec3(...body), mass),
    vec3(...lit),
    catches.pow(2.2).mul(mass).mul(light.raised),
  );
  const warmed = mix(raised, vec3(...warm), smoothstep(0.52, 0.8, folds.x).mul(light.warmth).mul(mass));
  const folded = warmed.mul(mix(1, 0.72, smoothstep(0.35, 0.62, folds.y)));
  const glow = fromMiddle.dot(fromMiddle).mul(-light.heart.narrow).exp().mul(light.heart.strength);
  return {
    catches,
    shade: folded.add(
      vec3(...heart)
        .mul(glow)
        .mul(thick.mul(0.9).add(0.45)),
    ),
  };
};
