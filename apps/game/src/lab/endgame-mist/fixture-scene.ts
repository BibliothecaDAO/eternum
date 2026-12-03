import { gameRegistryRow } from "../../../../../packages/core/src/test-support/game-registry";
import { GAME_FAMILIES } from "../../../../../config/source/common/native-preset-modes";
import { Euler, Matrix4, Vector3, type Camera, type Scene } from "three";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";
import { BiomeTypeToId, RealmLevels, TileOccupier, TroopType } from "@bibliothecadao/types";
import type { PipelineCompiler } from "@/three/pipeline-compiler";
import { FELT_CENTER } from "@/ui/config";
import {
  ClipTroopArmyLayer,
  type ClipTroopArmyPresentation,
} from "@/three/characters/clip-troops/clip-troop-army-layer";
import { createBaseRealmKit } from "@/three/structures/base-realm-kit";
import { SettlementModel } from "@/three/structures/settlement-model";
import { SpireManager } from "@/three/managers/spire-manager";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import type { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { advanceGameEnd, resetGameEnd } from "@/three/effects/endgame/state";
import { setEndgameView } from "@/three/effects/endgame/field";
import { endgameFrame } from "@/three/effects/endgame/sequence";
import { installLabGameRules } from "../lab-game-rules";
import { createEndgameFixture } from "./fixture";

type EndgameFixture = Pick<ReturnType<typeof createEndgameFixture>, "request" | "spires" | "realms" | "realm">;

/** Offline native facts and actors; the SpireManager and end sequence are the production implementation. */
export class EndgameFixtureScene {
  private readonly store = new NativeFactStore();
  private readonly projection = new WorldSpatialProjection({ store: this.store });
  private readonly fixture: EndgameFixture;
  private realms: SettlementModel | null = null;
  private armies: ClipTroopArmyLayer | null = null;
  private spires: SpireManager | null = null;
  private actors: ClipTroopArmyPresentation[] = [];
  private frame = endgameFrame(null);
  private terrain: ProceduralTerrain | null = null;
  private ownRealmOnly = false;
  private shown = true;
  constructor(fixture: EndgameFixture = createEndgameFixture(), centreShift = 0) {
    this.fixture = fixture;
    installLabGameRules(this.store, centreShift);
    const offset = FELT_CENTER();
    const facts = this.fixture.request.cells.flatMap((cell, i) => {
      const hex = { game_id: 1, alt: false, col: cell.col + offset, row: cell.row + offset };
      const nativeSpire = this.fixture.spires.some((p) => p.col === cell.col && p.row === cell.row);
      const army = this.fixture.realms.some(
        (p) => cell.row === p.row + 1 && (cell.col === p.col - 1 || cell.col === p.col + 1),
      );
      const realm = this.fixture.realms.some((p) => p.col === cell.col && p.row === cell.row);
      return [
        {
          model: "TileOpt",
          key: String(i + 100),
          value: { ...hex, data: String(BigInt(BiomeTypeToId[cell.biome!]) << 41n) },
        },
        ...(nativeSpire || realm || army
          ? [
              {
                model: "TileOccupancy",
                key: String(i + 2000),
                value: {
                  ...hex,
                  entity_id: i + 1,
                  category: nativeSpire
                    ? TileOccupier.DormantSpire
                    : realm
                      ? TileOccupier.RealmRegularLevel1
                      : TileOccupier.ExplorerKnightT1,
                  is_structure: realm,
                },
              },
            ]
          : []),
      ];
    });
    this.store.applyFacts(facts);
    this.setEnded(false);
    this.projection.start();
  }
  private setEnded(ended: boolean): void {
    this.store.applyFacts([
      {
        model: "GameRegistry",
        key: "1",
        value: gameRegistryRow({
          family: GAME_FAMILIES.blitz,
          start_main_at: "1",
          scheduled_end_at: "0",
          end_at: "0",
          settled: ended,
        }),
      },
    ]);
  }
  async prepare(scene: Scene, terrain: ProceduralTerrain, camera: Camera, compile: PipelineCompiler): Promise<void> {
    resetGameEnd();
    advanceGameEnd(1, false, 0);
    const asset = createBaseRealmKit(RealmLevels.Settlement);
    this.realms = new SettlementModel(asset, this.fixture.realms.length, "realm");
    await this.realms.prepare();
    await compile(this.realms.group, scene);
    scene.add(this.realms.group);
    this.terrain = terrain;
    this.placeRealms(this.fixture.realms);
    this.armies = new ClipTroopArmyLayer(scene, compile);
    this.actors = this.fixture.realms.flatMap((p, i) =>
      [0, 1].map((j) => {
        const w = terrainHexToWorld(p.col + (j ? 1 : -1), p.row + 1);
        return {
          category: TroopType.Knight,
          entityId: i * 2 + j + 1,
          motion: "idle" as const,
          groundSpeed: 0,
          position: new Vector3(w.x, terrain.sampleHeight(w.x, w.z), w.z),
          rotation: new Euler(0, i, 0),
          color: i % 2 ? "#a33b39" : "#e1b955",
        };
      }),
    );
    await this.armies.prewarmTemplates([TroopType.Knight]);
    const start = performance.now();
    while (this.armies.actorCount !== this.actors.length) {
      if (performance.now() - start > 20000) throw new Error("Fixture armies did not load");
      this.armies.sync(this.actors);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    this.spires = new SpireManager(scene, this.projection, undefined, terrain, compile);
    // The lab plays the end on demand, as a game in its last minutes: the veil is ready before it is asked for.
    this.spires.prepareGameEnd();
    await this.spires.prepare();
    this.spires.update(0, camera);
  }
  /**
   * Only the player's realm on the map, or every realm and army again. The day-end lab's new land is shrouded round
   * the realm, and the game draws nothing under the shroud.
   */
  showOnlyOwnRealm(only: boolean): void {
    this.ownRealmOnly = only;
    this.placeRealms(only ? [this.fixture.realm] : this.fixture.realms);
  }
  private placeRealms(sites: readonly { col: number; row: number }[]): void {
    const realms = this.realms,
      terrain = this.terrain;
    if (!realms || !terrain) return;
    const matrix = new Matrix4();
    sites.forEach((p, i) => {
      const w = terrainHexToWorld(p.col, p.row);
      matrix.makeRotationY(i * 0.6).setPosition(w.x, terrain.sampleHeight(w.x, w.z) + 0.025, w.z);
      realms.setMatrixAt(i, matrix);
      realms.setOrderAt(i, (i % 16) + 1);
    });
    realms.setCount(sites.length);
    realms.needsUpdate();
  }
  setShown(shown: boolean): void {
    this.shown = shown;
    if (this.realms) this.realms.group.visible = shown;
    this.spires?.setModelVisible(shown);
    if (!shown) this.armies?.sync([]);
  }
  play(): void {
    this.setEnded(true);
  }
  reset(): void {
    this.setEnded(false);
    resetGameEnd();
    advanceGameEnd(1, false, 0);
  }
  update(delta: number, _terrain: ProceduralTerrain, camera: Camera): void {
    const ended = this.store.require("GameRegistry", { game_id: 1 }).settled;
    this.frame = advanceGameEnd(1, ended, delta);
    this.spires?.advanceGameEnd(this.frame, delta, camera, this.fixture.realm);
    this.spires?.update(this.frame.finished ? 0 : delta, camera);
    setEndgameView(true, true, this.frame.spread);
    if (!this.frame.finished) {
      this.armies?.sync(this.ownRealmOnly || !this.shown ? [] : this.actors);
      this.armies?.update(delta);
      this.realms?.updateAnimations(delta);
    }
  }
  getSnapshot() {
    return {
      ...this.frame,
      sequence: "Fractured veil",
      duration: 9,
      realmSites: this.fixture.realms,
      realmCount: this.fixture.realms.length,
      armyCount: this.armies?.actorCount ?? 0,
      mistDraws: 0,
      ...this.spires?.getEndgameSnapshot(),
    };
  }
  dispose(): void {
    this.spires?.destroy();
    this.armies?.dispose();
    this.realms?.group.removeFromParent();
    this.realms?.dispose();
    this.projection.dispose();
    resetGameEnd();
  }
}
