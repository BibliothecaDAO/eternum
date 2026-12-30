import { useLayoutEffect, useState } from "react";
import {
  type StandingPlot,
  joinedTo,
  readCollectionGain,
  readPlaceRules,
  readRealmBoard,
} from "@bibliothecadao/eternum";
import { Vector3 } from "three";
import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useFramePart } from "@/hooks/use-frame-part";
import { useLatest } from "@/hooks/use-latest";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import { petPortrait } from "@/ui/design-system/domain-icon-meaning";
import { buildingName } from "../build/building-names";
import { words } from "@/ui/design-system/kit/words";
import { mistPicture } from "@/three/ui/ui-mist-picture";
import { kitOf, sceneTarget } from "@/three/ui/ui-kit";
import { column, image, row, text, stack } from "@/three/ui/ui-node";
import { visitRealm } from "@/three/scenes/realm-visit";
import { localHexPosition } from "@/three/scenes/hexception-layout";
import { clearingView, type ClearingLayout } from "@/three/scenes/clearing";
import { formatBps } from "../build/place-gain";
import { readCollectionCount, collectionPets, petHint } from "./pet-collection";
import type { PetVisitProps } from "./pet-visit";

export function Meadow({ realm, from, leave }: PetVisitProps) {
  return typeof from === "string" ? (
    <Clearing realm={realm} origin={from} leave={leave} />
  ) : (
    <Paddock realm={realm} from={from} leave={leave} />
  );
}

function Paddock({ realm, from: plot, leave }: PetVisitProps & { from: StandingPlot }) {
  const exit = useLatest(leave);
  useSheetCloses(leave);
  const plots = useNativeSelection(["Building"], (store) => {
    const board = readRealmBoard(store, realm);
    const joined = joinedTo(readPlaceRules(store, realm.game_id), board, plot);
    return joined.map(({ col, row }) => ({ col, row }));
  });
  useLayoutEffect(() => {
    return visitRealm({
      leave: () => exit.current(),
      start(_, surface) {
        const tiles = plots.map(localHexPosition);
        return {
          view(camera) {
            const mobile = camera.aspect < 1;
            const target = tiles
              .reduce((v, p) => v.add(new Vector3(p.x, surface.sampleHeight(p.x, p.z), p.z)), new Vector3())
              .divideScalar(tiles.length);
            const back = mobile ? new Vector3(-0.76, 0.63, 0.17).normalize() : new Vector3(0, 0.69, 0.724);
            const side = new Vector3(back.z, 0, -back.x).normalize();
            let width = mobile ? 2.16 : 4.7;
            for (const tile of tiles) {
              const delta = new Vector3(tile.x - target.x, 0, tile.z - target.z);
              width = Math.max(
                width,
                1.7 + 2 * Math.abs(delta.dot(side)),
                camera.aspect * (1.9 + 1.6 * Math.abs(delta.dot(back))),
              );
            }
            target.y += mobile ? -0.08 : 0.1;
            if (mobile) target.z -= 0.12;
            const distance = (width * camera.projectionMatrix.elements[5]) / (2 * camera.aspect);
            return { position: target.clone().addScaledVector(back, distance), target };
          },
          dispose() {},
        };
      },
    });
  }, [plots, exit]);
  useFramePart("visit", {
    build: ({ width, height, look }) =>
      column([row([kitOf(look).button(buildingName(plot.category), leave)])], {
        width,
        height,
        pad: [12, 12, 12, 12],
        element: { tag: "section", label: words.clearing.meadow },
      }),
  });
  return null;
}

function Clearing({ realm, origin, leave }: Omit<PetVisitProps, "from"> & { origin: string }) {
  const {
    setup: { store },
  } = useGame();
  const exit = useLatest(leave);
  useSheetCloses(leave);
  const rows = useNativeSelection(["Pet", "PetsFreed", "PetRules"], (facts) => collectionPets(facts, realm));
  const [selected, select] = useState(0);

  const [layout, show] = useState<ClearingLayout>();
  useLayoutEffect(() => {
    if (selected) layout?.focus(selected);
  }, [layout, selected]);
  const now = useCurrentBlockTimestamp();
  const rules = store.require("PetRules", { game_id: realm.game_id });
  const count = readCollectionCount(store, realm);
  const summary = words.clearing.summary(count, formatBps(readCollectionGain(store, realm)));
  const pet = rows[selected - 1];
  const kin = rows.filter((r) => r.family === pet?.family);
  const hint = pet && petHint(store, realm, pet, now);
  const family =
    pet && kin.length > 1 ? words.clearing.complete(kin.length, pet.family, formatBps(rules.family_bps)) : "";
  useLayoutEffect(() => {
    const mount = () =>
      visitRealm({
        leave: () => exit.current(),
        start: (scene) => clearingView(scene, rows, window.innerWidth < window.innerHeight, mistPicture().image, show),
      });
    let stop = mount();
    const resize = () => {
      stop();
      stop = mount();
    };
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      stop();
    };
  }, [rows, exit]);
  useFramePart("visit", {
    build: ({ width, height, look }) => {
      const { button, panel } = kitOf(look),
        { type, tone } = look;
      const mobile = width < height;
      const body = mobile ? type.body : type.strong;
      const bottom = panel({
        face: "pane",
        width: Math.min(width - 24, 520),
        body: pet
          ? [
              row(
                [
                  pet.freed && image(petPortrait(pet.model), 60),
                  column(
                    [
                      text(words.clearing.strength(pet.name, formatBps(pet.strength)), type.strong, tone.gold),
                      hint && text(hint, body, tone.ink),
                      family && text(family, type.label, tone.muted),
                    ],
                    { gap: 4, grow: 1 },
                  ),
                ],
                { gap: 10, align: "center" },
              ),
            ]
          : [text(words.clearing.name, type.heading, tone.gold), text(summary, body, tone.ink)],
        align: pet ? "stretch" : "center",
        gap: 6,
        pad: [10, 16, 10, 16],
      });
      const labels =
        layout?.labels.map(({ x, y, members }) =>
          row(
            [
              panel({
                face: "strip",
                body: [
                  text(members[0]!.family, type.labelStrong, members.every((p) => p.freed) ? tone.gold : tone.ink),
                ],
                pad: [4, 12, 4, 12],
              }),
            ],
            { width: 180, justify: "center", offset: [x * width - 90, y * height - 16] },
          ),
        ) ?? [];
      const size = mobile ? Math.max(40, width / 9) : Math.min(80, width / 20);
      const spots =
        layout?.pets.map(({ x, y, kind }) =>
          sceneTarget(rows[kind - 1]!.name, () => select(kind), x * width, y * height, size),
        ) ?? [];
      return stack(
        [
          ...labels,
          ...spots,
          column([row([button(origin, leave)]), row([bottom], { justify: "center" })], {
            justify: "between",
            width,
            height,
            pad: [12, 12, 24, 12],
            element: { tag: "section", label: words.clearing.name },
          }),
        ],
        { width, height, align: "start", justify: "start" },
      );
    },
  });
  return null;
}
