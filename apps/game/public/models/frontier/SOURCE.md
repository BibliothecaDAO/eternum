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
clips, and lights a beast below the Surface with its layer's glow over its own colours. The structure manager mounts
site guards on it, the map's Deep sites their beasts.

The [outpost ruin](../outposts/SOURCE.md) keeps its masonry, with the violet residue removed from the packed source.
`RuinModel` adds one instanced mist draw per ruin batch. Clearing the ruin removes that instance and its mist.
`verify:fallen-realm` remains a read-only decoded-triangle gate.

## The Deep Shadow

The Hollow's Shadow has one row, `DEEP_SHADOW` (`packages/types/src/words/nouns.ts`): its model and its scale. Until its
own rig is delivered it stands on the lich's. The delivered rig ships as `rigged/beast-<species>.glb` with its
`BeastModel`, `FRONTIER_BEASTS` and `RIGGED_BEAST_SPECS` entries, then the row names it. `verify:beasts` checks the
row's model at the row's scale.

## Hollow stragglers

The Hollow's stragglers are the shipped troops in a corrupted paint: `public/models/frontier/stragglers/<model>.glb`,
one for each row of `STRAGGLERS` (`packages/types/src/words/nouns.ts`), keyed by the troop it comes from. Each keeps its
troop's meshes, rig, clips and UVs; only the colour textures and the lance's colours change. The paint is
`asset-sources/frontier-stragglers/paint.json`: each class of the troop's texture (cloth, gold, skin, leather, steel)
maps its brightness onto a dark-to-light ramp, and no painted colour is bluer than it is red, so the troop shader's
owner cloth dye never reaches a straggler. From `apps/game`, with `ktx` installed, repaint and compress all three:

```sh
pnpm paint:stragglers
pnpm verify:stragglers
```

`verify:stragglers` checks one file per catalogue row, each with its troop's bones, parts, clips and vertex counts and a
new paint, and that the paint gives no colour the owner cloth dye takes.

## Troop skins

A troop skin is a new paint on a shipped troop: `public/models/troops/skins/<paint>/<surface>.ktx2`, one colour texture
for each surface of its row in `src/three/characters/clip-troops/troop-skins.ts`. The four Aspect Knights and the gift
Archer keep the troop's meshes, rig, clips, UVs and metal and roughness maps. The row names the mesh each texture goes
on and the one mesh that takes the owner's dye, the hood.

The paint is `asset-sources/troop-skins/<paint>.json`, a list of layers for each surface: ramps over the shipped
texture's brightness, borders along a part's edge, cracks and spots, and drawings in UV space (the SVG files beside it).
`parts.json` names the parts by a point of their UV island. Metal is painted near grey, so it takes the tier's tint;
cloth, bone and marble are painted warm enough to keep their own colour at every tier. The command refuses a skin that
paints over the hood's dye. From `apps/game`, with `ktx` installed, repaint and compress all five, or the ones named:

```sh
pnpm paint:troop-skins
pnpm paint:troop-skins gilded-bone
pnpm verify:troop-skins
```
