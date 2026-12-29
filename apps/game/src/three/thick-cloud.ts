import { DataTexture, HalfFloatType, LinearFilter, MirroredRepeatWrapping, RedFormat } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { mix, normalize, smoothstep, texture, vec2, vec3 } from "three/tsl";

import { NOISE, unpackCloud } from "./launcher/ground-file";
import { fetchModel, modelPath } from "./utils/model-url";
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

const { deep, body, lit, warm, heart } = MIST_COLORS.cloud;

const noisePicture = new DataTexture(null, NOISE.pixels, NOISE.pixels, RedFormat, HalfFloatType);
noisePicture.wrapS = noisePicture.wrapT = MirroredRepeatWrapping;
noisePicture.minFilter = noisePicture.magFilter = LinearFilter;

export async function loadCloudPicture(): Promise<void> {
  const response = await fetchModel(modelPath(NOISE.file));
  if (!response.ok) throw new Error(`The cloud picture did not load: ${response.status}`);
  noisePicture.image.data = await unpackCloud(await response.arrayBuffer());
  noisePicture.needsUpdate = true;
}

export const cloudNoise = (at: Node<"vec2">): Node<"float"> => texture(noisePicture, at.add(1).div(NOISE.span)).r;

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
