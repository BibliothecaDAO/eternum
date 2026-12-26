import {
  Color,
  DoubleSide,
  Mesh,
  type MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from "three";
import { color, mix, positionLocal, sin, smoothstep, texture, time, uniform, uv, vec2, vec3 } from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";

const NO_FACTION = "#7c6a52";

export interface FactionColours {
  colour: string | null;
  signUrl: string | null;
}

interface HungBanner {
  wear: (hex: string, sign: Texture | null) => void;
}

export const hangBanner = (wide: number, tall: number) => {
  const geometry = new PlaneGeometry(wide, tall, 10, 24);
  const spots = geometry.attributes.position!;
  for (let index = 0; index < spots.count; index++) {
    const down = 0.5 - spots.getY(index) / tall;
    const beyond = Math.max(0, (down - 0.86) / 0.14);
    const outward = Math.abs(spots.getX(index)) / (wide / 2);
    spots.setY(index, spots.getY(index) + (1 - outward) * -wide * 0.32 * beyond);
  }
  const cloth = uniform(new Color("#5a4a3c"));
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.9 });
  const crestAt = vec2(
    uv().x.sub(0.5).mul(1.35).add(0.5),
    uv()
      .y.sub(0.4)
      .mul((1.35 * tall) / wide)
      .add(0.5),
  );
  const crest = texture(new Texture(), crestAt);
  const marks = uniform(0);
  const within = (at: Node<"float">) => smoothstep(0, 0.02, at).mul(smoothstep(1, 0.98, at));
  const inside = within(crestAt.x).mul(within(crestAt.y));
  const down = uv().y.oneMinus();
  const folds = sin(uv().x.mul(17).add(down.mul(2)))
    .mul(0.16)
    .add(0.92);
  const edge = uv().x.sub(0.5).abs();
  const trim = smoothstep(0.435, 0.445, edge)
    .add(smoothstep(0.975, 0.98, uv().y))
    .clamp(0, 1);
  const dyed = mix(cloth, color("#f0bd4e"), trim);
  const painted = mix(dyed, crest.rgb.mul(1.2), crest.a.mul(inside).mul(marks)).mul(folds);
  material.positionNode = positionLocal.add(
    vec3(0, 0, sin(uv().x.mul(5).add(down.mul(4)).sub(time.mul(1.1))).mul(down.mul(0.07))),
  );
  material.colorNode = painted;
  material.emissiveNode = painted.mul(0.3);
  const banner = new Mesh(geometry, material);
  banner.castShadow = banner.receiveShadow = true;
  const wear = (hex: string, sign: Texture | null) => {
    cloth.value.set(hex).multiplyScalar(0.55);
    marks.value = sign ? 1 : 0;
    if (sign) crest.value = sign;
  };
  return { banner, wear };
};

const loadSign = async (url: string): Promise<Texture> => {
  const sign = await new TextureLoader().loadAsync(url);
  sign.colorSpace = SRGBColorSpace;
  return sign;
};

export const dressInColours = (banners: readonly HungBanner[], velvet: MeshStandardMaterial) => {
  let worn: FactionColours | null = null;
  let hung: Texture | null = null;
  const hang = (hex: string, sign: Texture | null) => {
    banners.forEach((banner) => banner.wear(hex, sign));
    hung?.dispose();
    hung = sign;
  };
  return ({ colour, signUrl }: FactionColours): void => {
    if (worn?.colour === colour && worn.signUrl === signUrl) return;
    const wanted = { colour, signUrl };
    const hex = colour ?? NO_FACTION;
    worn = wanted;
    velvet.color.set(hex).multiplyScalar(0.55);
    velvet.emissive.copy(velvet.color);
    hang(hex, null);
    if (!signUrl) return;
    void loadSign(signUrl).then((sign) => {
      if (worn === wanted) hang(hex, sign);
      else sign.dispose();
    });
  };
};
