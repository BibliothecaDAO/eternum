import { Group, MathUtils, Mesh } from "three";

interface NightUniformHandle {
  value: number;
}

export class RiftPresentation {
  private readonly nightUniforms = new Set<NightUniformHandle>();

  constructor(object: Group) {
    object.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
        const nightUniform = (material.userData as { nightAmount?: NightUniformHandle } | undefined)?.nightAmount;
        if (nightUniform && typeof nightUniform.value === "number") this.nightUniforms.add(nightUniform);
      }
    });
  }

  setNightAmount(amount: number): void {
    const night = MathUtils.clamp(amount, 0, 1);
    for (const uniform of this.nightUniforms) uniform.value = night;
  }

  dispose(): void {
    this.nightUniforms.clear();
  }
}
