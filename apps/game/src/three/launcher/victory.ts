import { TroopType } from "@bibliothecadao/types";
import { CylinderGeometry, Mesh, MeshStandardMaterial, Vector3 } from "three";

import { SIDE_HEX } from "@/tokens";

import type { Pose } from "./camera-pose";
import { castShafts, floatMotes, layCobbles, lightFire } from "./dressing";
import { castGlow } from "./glow";
import { homeLand } from "./home";
import { landPlace } from "./land";
import type { LandSet, Spot } from "./land-set";

const { Knight, Archer, Paladin } = TroopType;
const HEART = [0.2, 8.2] as const;
const CHEST = [HEART[0] + 0.85, HEART[1] + 0.95] as const;

const guest = (id: number, category: TroopType, right: number, near: number, yaw: number) => ({
  id,
  category,
  nudge: [HEART[0] + right, HEART[1] + near] satisfies Spot as Spot,
  hex: [0, 0] as const,
  yaw,
  color: SIDE_HEX.own,
});

const campfireLand = (): LandSet => {
  const home = homeLand();
  return {
    ...home,
    key: "launcher-campfire",
    mood: "night",
    light: { at: [HEART[0], 1.3, HEART[1] + 0.5], tint: "#ff9a50", power: 5, reach: 9 },
    clear: (x, z) => Math.hypot(x, z - 3) < 11,
    pieces: [
      ...home.pieces,
      { path: "procedural:reward-tile:chest", hex: [0, 0], nudge: CHEST, yaw: -0.25, scale: 0.55 },
    ],
    troops: [
      guest(1, Knight, -1.05, 0.35, 0.9),
      guest(2, Archer, -0.55, -1, 0.35),
      guest(3, Paladin, 1.15, -0.5, -0.6),
    ],
    async dress(stage) {
      const { add, heightAt } = stage;
      await home.dress(stage);
      const ground = heightAt(...HEART);
      const stones = Array.from({ length: 11 }, (_, index) => {
        const turn = (index / 11) * Math.PI * 2;
        return [HEART[0] + Math.cos(turn) * 0.42, HEART[1] + Math.sin(turn) * 0.42, 0.22] as [number, number, number];
      });
      add(layCobbles(stones, heightAt, ["#6f665c", "#8a7f72"]));
      const bark = new MeshStandardMaterial({ color: "#4a2d1a", roughness: 0.9, flatShading: true });
      for (let log = 0; log < 4; log++) {
        const wood = new Mesh(new CylinderGeometry(0.05, 0.065, 0.6, 7), bark);
        wood.position.set(HEART[0], ground + 0.14, HEART[1]);
        wood.rotation.set(Math.PI / 2 - 0.35, (log / 4) * Math.PI * 2, 0, "YXZ");
        add(wood);
      }
      const fire = lightFire(0.72, { deep: "#ff4d0d", bright: "#ffb84a" });
      fire.position.set(HEART[0], ground + 0.08, HEART[1]);
      add(fire);
      const front = castGlow("#ffb873", 2.6, 0.4);
      front.position.set(HEART[0], ground + 0.12, HEART[1] + 1.2);
      add(front);
      add(
        floatMotes(new Vector3(HEART[0], ground + 0.4, HEART[1]), new Vector3(1.4, 3.6, 1.2), 70, {
          color: "#ff9a3c",
          power: 5,
          size: 0.04,
          rise: 0.24,
          flicker: 0.5,
        }),
      );
      const prize = new Vector3(CHEST[0], ground + 0.45, CHEST[1]);
      const shine = castGlow("#ffcf6b", 1.2, 0.5);
      shine.position.set(CHEST[0], ground + 0.1, CHEST[1]);
      add(shine);
      add(
        castShafts(
          [-0.22, 0, 0.22].map((x) => ({
            from: prize.clone().add(new Vector3(x * 3, 1.5, 0)),
            to: prize.clone().add(new Vector3(x, -0.2, 0)),
            wide: 0.45,
          })),
          { color: "#ffd06a", power: 0.28 },
        ),
      );
      add(
        floatMotes(prize, new Vector3(0.9, 1.1, 0.7), 40, {
          color: "#ffe08a",
          power: 5,
          size: 0.045,
          rise: 0.15,
          flicker: 0.7,
        }),
      );
    },
  };
};

const POSES = {
  desktop: { target: [0.2, 1.15, 8], distance: 6, tilt: 82, turn: -9, fov: 46 },
  phone: { target: [0.2, 0.85, 8], distance: 6.6, tilt: 80, turn: 1, fov: 54 },
} as const satisfies Record<string, Pose>;

export const victoryPlace = landPlace(campfireLand(), ({ phone }) => POSES[phone ? "phone" : "desktop"]);
