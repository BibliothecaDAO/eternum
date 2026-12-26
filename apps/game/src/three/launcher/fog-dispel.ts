import type Node from "three/src/nodes/core/Node.js";
import { abs, atan, max, mix, smoothstep, vec2, vec3 } from "three/tsl";

interface FogSeen {
  cover: Node<"float">;
  shade: Node<"vec3">;
}

interface FogToDispel extends FogSeen {
  at: Node<"vec2">;
  cleared: Node<"float">;
  thick: Node<"float">;
  seconds: Node<"float">;
  noise(at: Node<"vec2">): Node<"float">;
}

const RIM_AT = 0.31;
const GATE_SPACE = { side: 0.56, sideFrom: 0.45, foot: -0.372, footFrom: -0.31 } as const;

const outInTheHexagon = (at: Node<"vec2">): Node<"float"> =>
  max(abs(at.x), abs(at.x).mul(0.5).add(abs(at.y).mul(0.8660254))).div(0.8660254);

const bellOf = (away: Node<"float">, wide: number): Node<"float"> => away.div(wide).pow(2).negate().exp();

export const dispelled = ({ at, cleared, cover, shade, thick, noise, seconds }: FogToDispel): FogSeen => {
  const out = outInTheHexagon(at).toVar();
  const offTheRim = out.sub(RIM_AT);
  const aside = abs(atan(at.x, at.y)).toVar();
  const threads = smoothstep(
    0.28,
    0.66,
    noise(
      vec2(aside.mul(1.5), out.mul(17))
        .add(at.mul(3))
        .add(vec2(seconds.mul(0.2), 0)),
    ),
  ).toVar();
  const begun = smoothstep(0, 0.03, cleared);

  const burnt = cleared.mul(1.4).sub(0.12);
  const alongTheRim = aside.div(Math.PI);
  const toTheFire = alongTheRim.add(thick.sub(0.46).mul(0.42)).add(threads.sub(0.5).mul(0.14)).sub(burnt).toVar();
  const ember = bellOf(toTheFire.sub(0.015), 0.02).mul(begun);
  const warmth = bellOf(toTheFire.sub(0.08), 0.1).mul(begun);
  const toTheLight = alongTheRim.sub(burnt);
  const light = smoothstep(0.04, -0.05, toTheLight)
    .mul(toTheLight.min(0).mul(9).exp())
    .mul(smoothstep(0.04, 0.012, abs(offTheRim.add(0.004))))
    .mul(begun);

  const left = max(cover.mul(mix(1, smoothstep(0, 0.07, toTheFire), begun)), ember.mul(cover).mul(0.9));
  const inItsSpace = smoothstep(GATE_SPACE.side, GATE_SPACE.sideFrom, out).mul(
    smoothstep(GATE_SPACE.foot, GATE_SPACE.footFrom, at.y),
  );
  const glowing = mix(shade.add(vec3(0.55, 0.3, 0.95).mul(warmth).mul(0.7)), vec3(1.1, 0.86, 0.62), ember.mul(0.8));
  return {
    cover: max(left, light.mul(0.92))
      .mul(mix(1, inItsSpace, smoothstep(0, 0.3, cleared)))
      .mul(smoothstep(0.9, 1, cleared).oneMinus()),
    shade: mix(glowing, vec3(1.15, 1.05, 0.8), light),
  };
};
