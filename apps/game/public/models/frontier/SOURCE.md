# Frontier beast models

All nineteen production beasts (Surface five, Veil five, Hollow five, and Deep four) ship rigged, one file each at
`public/models/frontier/rigged/beast-<species>.glb`, from the contributor's Blender rigs (Mixamo skeletons, an `idle`
loop, `attack` takes, `hit` and `death`). Concept paintings remain under
`apps/game/asset-sources/frontier-beasts/refined/` as references.

## Rebuild and validate

From `apps/game`, with workspace dependencies and `ktx` installed, compress a rig's Blender export in place:

```sh
node scripts/compress-models.mjs --only frontier/rigged/beast-<species>.glb
pnpm verify:beasts
```

The pipeline starts every clip at its first frame (Blender exports all takes on one timeline), merges untextured
materials into one palette draw, encodes colour as ETC1S and technical maps as UASTC KTX2 at 1,024 px at most, and
compresses the skinned geometry with meshopt. `verify:beasts` checks each rig's skeleton, clips, effect bones, textures,
idle height and hex fit at its largest catalogue scale. The lab is `/lab/biomes?beasts=1&structures=1`: every species
and site on each biome and layer; `/lab/motion` plays each beast's clips.

## Runtime identity and placement

`packages/core/src/utils/frontier-beast.ts` resolves each site's beast and scale from the one table by family and layer
(`BEASTS`, `packages/types/src/words/nouns.ts`), and each Deep site's beast by its kind (`DEEP_BEASTS`). Every species
ships its own model with no fallback stand-in. No combat tier or count rule is derived from this art.

`RIGGED_BEAST_SPECS` (`src/three/structures/rigged-beasts.ts`) gives each species its fit to the hex, idle height, idle
pace and attack effect. `RiggedBeastLayer` loads a species the first time one is seen, plays its idle loop and its fight
clips, and paints a beast below the Surface with its layer's glow; a Deep beast wears its site's colours. The structure
manager mounts site guards on it, the map's Deep sites their beasts.

The [outpost ruin](../outposts/SOURCE.md) keeps its masonry, with the violet residue removed from the packed source.
`RuinModel` adds one instanced mist draw per ruin batch. Clearing the ruin removes that instance and its mist.
`verify:fallen-realm` remains a read-only decoded-triangle gate.
