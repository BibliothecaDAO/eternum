import { AdditiveBlending, Group, Mesh, PlaneGeometry, type PerspectiveCamera, type Texture } from "three";
import { smoothstep, uniform, uv, vec2 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { tint } from "@/three/utils/tint";

import { type Fog, raiseFog } from "./gate-fog";
import { fogInOutlines } from "./fog-shapes";
import { GateWindow } from "./gate-window";
import { FRONTIER_FOG, FRONTIER_STAR, GAME_MARKS } from "./game-marks/drawn-marks";
import { facetedGeometry } from "./game-marks/faceted-piece";
import { type MarkMetal, markMetal } from "./game-marks/mark-metal";

const REACH = 0.31;
const OPENING = {
  box: { wide: 2.6, tall: 2.6 },
  outline: Array.from({ length: 6 }, (_, corner) => {
    const turn = (corner * Math.PI) / 3;
    return [Math.sin(turn) * 0.95, Math.cos(turn) * 0.95];
  }),
  clearsIn: 1.2,
} as const;
const FOG_BOX = { wide: 1.7, tall: 1.5 } as const;
const STAR = { at: [0, 0.345, 0.05], size: 0.42, turnsASecond: 9.5, idles: 0.05 } as const;
const ROUND = { lasts: 14, spinsUp: [2.5, 3.1], slows: [4, 8.5], clears: [2.7, 4.4], returns: [5.2, 12.8] } as const;
const CLEAR_UNDER = 0.1;
const ENTERING = { spinsUp: [0, 0.6], clears: [0.35, 2.05] } as const;

type Span = readonly [from: number, to: number];

const shareOf = ([from, to]: Span, seconds: number): number => Math.min(1, Math.max(0, (seconds - from) / (to - from)));
const smooth = (share: number): number => share * share * (3 - 2 * share);
const clearedBy = (share: number): number => smooth(share) * 0.35 + share * 0.65;

const haloMaterial = () => {
  const strength = uniform(0);
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  });
  const near = smoothstep(0.5, 0, uv().sub(vec2(0.5)).length());
  material.colorNode = tint("#ffecbc");
  material.opacityNode = near.mul(near).mul(strength);
  return { material, strength };
};

export class StarGate {
  readonly group = new Group();
  private readonly star = new Group();
  private readonly ring: MarkMetal;
  private readonly gold: MarkMetal;
  private readonly halo = haloMaterial();
  private readonly fog: Fog;
  private readonly opening: Fog;
  private readonly window: GateWindow;
  private round = 0;
  private enteredFor: number | null = null;
  private shows = false;
  private behind: string | null = null;
  private closing = false;

  constructor(size: number) {
    const lit = uniform(0);
    this.ring = markMetal(lit);
    this.gold = markMetal(lit);
    const shown = new Group();
    shown.scale.setScalar(size);
    this.star.add(new Mesh(facetedGeometry([FRONTIER_STAR]), this.gold.material));
    this.star.position.set(...STAR.at);
    this.star.scale.setScalar(STAR.size);
    const halo = new Mesh(new PlaneGeometry(1.05, 1.05), this.halo.material);
    halo.position.z = -0.12;
    this.fog = raiseFog(fogInOutlines(FOG_BOX, FRONTIER_FOG), {
      ...FOG_BOX,
      scale: 3.6,
      glow: 0.8,
      returnsFromTheFoot: true,
    });
    this.fog.mesh.position.z = 0.075;
    shown.add(
      new Mesh(facetedGeometry(GAME_MARKS.frontier.pieces), this.ring.material),
      this.star,
      halo,
      this.fog.mesh,
    );
    this.opening = raiseFog(fogInOutlines(OPENING.box, [OPENING.outline]), { ...OPENING.box, scale: 1.4, glow: 0.7 });
    this.opening.mesh.scale.setScalar(REACH * size);
    this.opening.mesh.position.z = -0.1;
    this.window = new GateWindow(REACH * size);
    this.window.mesh.position.z = -0.16;
    this.group.add(shown, this.window.mesh, this.opening.mesh);
  }

  get shownWhole(): number {
    return this.window.share;
  }

  get isPictured(): boolean {
    return this.shows;
  }

  get isThrough(): boolean {
    return this.enteredFor !== null && this.window.fillsTheScreen;
  }

  get isClear(): boolean {
    return this.shows && (this.fog.cleared.value === 1 || this.fog.returned.value < CLEAR_UNDER);
  }

  get secondsEntered(): number | null {
    return this.enteredFor;
  }

  get isTurning(): boolean {
    return this.closing;
  }

  turnTo(behind: string | null): void {
    if (behind === this.behind) return;
    this.behind = behind;
    this.close();
  }

  show(behind: Texture | null): void {
    if (this.closing) return;
    if (behind === null) return this.close();
    this.shows = true;
    this.window.show(behind);
  }

  private close(): void {
    this.shows = false;
    this.closing = this.opening.returned.value < 1;
    if (!this.closing) this.window.show(null);
  }

  enter(): void {
    this.enteredFor ??= 0;
  }

  stand(): void {
    this.enteredFor = null;
    this.round = 0;
    this.fog.cleared.value = 0;
    this.fog.returned.value = 1;
    this.window.rest();
    if (this.closing) this.opening.returned.value = 1;
  }

  advance(seconds: number, camera: PerspectiveCamera): void {
    this.window.look(camera);
    this.clearTheOpening(seconds);
    if (this.enteredFor !== null) this.goOnEntering(seconds);
    else if (this.shows || this.round > ROUND.clears[0]) this.goRound(seconds);
    else this.rest(seconds);
  }

  private clearTheOpening(seconds: number): void {
    const { returned, mesh } = this.opening;
    const step = seconds / OPENING.clearsIn;
    returned.value = Math.min(1, Math.max(0, returned.value + (this.shows ? -step : step)));
    mesh.visible = returned.value > 0;
    if (this.closing && returned.value === 1) this.close();
  }

  private goOnEntering(seconds: number): void {
    this.enteredFor! += seconds;
    this.turn(seconds, smooth(shareOf(ENTERING.spinsUp, this.enteredFor!)));
    const { cleared } = this.fog;
    cleared.value = Math.max(cleared.value, clearedBy(shareOf(ENTERING.clears, this.enteredFor!)));
  }

  private rest(seconds: number): void {
    this.round = 0;
    this.turn(seconds, STAR.idles);
  }

  private goRound(seconds: number): void {
    this.round = (this.round + seconds) % ROUND.lasts;
    const spins = smooth(shareOf(ROUND.spinsUp, this.round)) * (1 - smooth(shareOf(ROUND.slows, this.round)));
    this.turn(seconds, STAR.idles + (1 - STAR.idles) * spins);
    const comesBack = this.round >= ROUND.returns[0];
    this.fog.cleared.value = comesBack ? 0 : clearedBy(shareOf(ROUND.clears, this.round));
    this.fog.returned.value = comesBack ? shareOf(ROUND.returns, this.round) : 1;
  }

  private turn(seconds: number, speed: number): void {
    const lit = smooth(shareOf([0.35, 0.95], speed));
    this.star.rotation.y += seconds * STAR.turnsASecond * speed;
    this.star.scale.setScalar(STAR.size * (1 + 0.09 * lit));
    this.gold.glow.value = 0.42 * lit;
    this.ring.glow.value = 0.2 * lit;
    this.halo.strength.value = (0.05 + 0.1 * lit) * Math.max(0, 1 - 2.2 * this.window.share);
  }
}
