import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { CLIP_TROOP_MODELS } from "../../src/three/characters/clip-troops/clip-troop-models";
import { nonEmpty } from "../../src/testing/non-empty";
import { createModelIO } from "../lib/model-io.mjs";
import { countOwnerCloth, readKtx2Pixels } from "../lib/troop-paint.mjs";
import { TROOP_SKINS } from "@bibliothecadao/types";
import { LEAST_DYED_SHARE, meshNamed } from "./troop-skin-list.mjs";

const SKINS_FOLDER = "troops/skins";
const SKIN_BUDGET_BYTES = 320_000;
const UNPAINTED_TEXTURES = ["helmet_basecolor", "shield_logo_placeholder"];

const modelPath = (file) => fileURLToPath(new URL(`../../public/models/${file}`, import.meta.url));

async function readShippedTroop({ troop }) {
  return (await createModelIO()).read(modelPath(CLIP_TROOP_MODELS[troop].file));
}

function shippedTexture(document, meshName) {
  return meshNamed(document, meshName).listPrimitives()[0].getMaterial().getBaseColorTexture();
}

function pictureFormat(ktx2) {
  const [vkFormat, typeSize, width, height, depth, layers, faces, levels, supercompression] = Array.from(
    { length: 9 },
    (_, index) => ktx2.readUInt32LE(12 + index * 4),
  );
  return { vkFormat, typeSize, width, height, depth, layers, faces, levels, supercompression };
}

it("ships one folder of textures per skin row and nothing else", () => {
  const shipped = readdirSync(modelPath(SKINS_FOLDER), { recursive: true }).filter((name) => name.includes("."));
  expect(shipped.map((name) => `${SKINS_FOLDER}/${name}`).sort()).toEqual(
    TROOP_SKINS.flatMap(({ textures }) => Object.values(textures)).sort(),
  );
});

for (const skin of nonEmpty(TROOP_SKINS)) {
  it(`${skin.paint} repaints every part of the shipped ${skin.troop}, in its texture format`, async () => {
    const troop = await readShippedTroop(skin);
    const painted = Object.values(skin.meshes).map((mesh) => shippedTexture(troop, mesh).getName());
    const colourTextures = troop
      .getRoot()
      .listMaterials()
      .map((material) => material.getBaseColorTexture().getName());
    expect(skin.meshes[skin.dyed].toLowerCase()).toBe("hood");
    expect([...painted].sort()).toEqual(colourTextures.filter((name) => !UNPAINTED_TEXTURES.includes(name)).sort());

    for (const [surface, file] of nonEmpty(Object.entries(skin.textures))) {
      const shipped = Buffer.from(shippedTexture(troop, skin.meshes[surface]).getImage());
      const repainted = readFileSync(modelPath(file));
      expect(pictureFormat(repainted), file).toEqual(pictureFormat(shipped));
      expect(repainted.equals(shipped), file).toBe(false);
    }
  });

  it(`${skin.paint} shows the owner's dye on its hood, as the shipped ${skin.troop} does`, async () => {
    const shipped = shippedTexture(await readShippedTroop(skin), skin.meshes[skin.dyed]).getImage();
    const dyedToday = countOwnerCloth(await readKtx2Pixels(shipped));
    const dyed = countOwnerCloth(await readKtx2Pixels(readFileSync(modelPath(skin.textures[skin.dyed]))));
    expect(dyedToday).toBeGreaterThan(0);
    expect(dyed / dyedToday).toBeGreaterThan(LEAST_DYED_SHARE);
  });

  it(`${skin.paint} stays within ${SKIN_BUDGET_BYTES} bytes`, () => {
    const bytes = Object.values(skin.textures).reduce((sum, file) => sum + statSync(modelPath(file)).size, 0);
    expect(bytes).toBeLessThan(SKIN_BUDGET_BYTES);
  });
}
