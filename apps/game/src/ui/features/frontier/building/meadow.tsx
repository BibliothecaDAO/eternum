import { useLayoutEffect, useState } from "react";
import { joinedTo, readCollectionGain, readPlaceRules, readRealmBoard, waitingPets } from "@bibliothecadao/eternum";
import { Vector3 } from "three";
import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useFramePart } from "@/hooks/use-frame-part";
import { useLatest } from "@/hooks/use-latest";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import { petPortrait } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { mistPicture } from "@/three/ui/ui-mist-picture";
import { kitOf, sceneTarget } from "@/three/ui/ui-kit";
import { column, image, row, text, stack } from "@/three/ui/ui-node";
import { visitRealm } from "@/three/scenes/realm-visit";
import { localHexPosition } from "@/three/scenes/hexception-layout";
import { clearingView, type ClearingLayout } from "@/three/scenes/clearing";
import { formatBps } from "../build/place-gain";
import { collectionCount, collectionPets, petHint } from "./pet-collection";
import type { PetVisitProps } from "./pet-visit";

const say = words.clearing;

export function Meadow({ realm, from, leave }: PetVisitProps) {
  const [inside, enter] = useState(false);
  if (typeof from === "string")
    return <Clearing realm={realm} origin={from === "castle" ? words.castle : words.hud.map} leave={leave} />;
  if (inside) return <Clearing realm={realm} origin={say.meadow} leave={() => enter(false)} />;
  return <Paddock realm={realm} from={from} leave={leave} open={() => enter(true)} />;
}

type PaddockProps = PetVisitProps & { from: Exclude<PetVisitProps["from"], string>; open: () => void };

function Paddock({ realm, from: { plot, fill, strength, housing }, leave, open }: PaddockProps) {
  const exit = useLatest(leave);
  useSheetCloses(leave);
  const plots = useNativeSelection(["Building"], (store) => {
    const board = readRealmBoard(store, realm);
    const joined = joinedTo(readPlaceRules(store, realm.game_id), board, plot);
    return joined.map(({ col, row }) => ({ col, row }));
  });
  const { waiting, count } = useNativeSelection(["Pet", "PetsFreed"], (store) => {
    const freed = store.get("PetsFreed", { game_id: realm.game_id, entity_id: realm.entity_id })?.kinds ?? 0n;
    return { waiting: waitingPets(readRealmBoard(store, realm)).length, count: collectionCount(freed) };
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
    build: ({ width, height, look }) => {
      const { button, panel } = kitOf(look),
        { type, tone } = look;
      const bottom = panel({
        face: "pane",
        width: Math.min(width - 24, 400),
        body: [
          row(
            [
              image(iconUrl("pasture"), 44),
              column(
                [
                  text(words.places.pets(fill), type.strong, tone.ink),
                  text(say.waiting(waiting), type.label, tone.muted),
                ],
                { grow: 1 },
              ),
              text(formatBps(strength), type.value, tone.gold),
            ],
            { gap: 10, align: "center" },
          ),
          button(say.fill, housing?.house ?? null, {
            kind: "primary",
            disabled: !housing,
            busy: housing?.busy ? words.places.housing : undefined,
          }),
        ],
        gap: 8,
        pad: [12, 16, 12, 16],
      });
      return column(
        [
          row([button(words.close, leave), button(say.name, open, { end: text(count, type.strong, tone.gold) })], {
            justify: "between",
          }),
          row([bottom], { justify: "center" }),
        ],
        { justify: "between", width, height, pad: [12, 12, 24, 12], element: { tag: "section", label: say.meadow } },
      );
    },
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
  const count = collectionCount(
    store.get("PetsFreed", { game_id: realm.game_id, entity_id: realm.entity_id })?.kinds ?? 0n,
  );
  const summary = say.summary(count, formatBps(readCollectionGain(store, realm)));
  const pet = rows[selected - 1];
  const kin = rows.filter((r) => r.family === pet?.family);
  const hint = pet && petHint(store, realm, pet, now);
  const family = pet && kin.length > 1 ? say.complete(kin.length, pet.family, formatBps(rules.family_bps)) : "";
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
                      text(say.strength(pet.name, formatBps(pet.strength)), type.strong, tone.gold),
                      hint && text(hint, body, tone.ink),
                      family && text(family, type.label, tone.muted),
                    ],
                    { gap: 4, grow: 1 },
                  ),
                ],
                { gap: 10, align: "center" },
              ),
            ]
          : [text(say.title, type.heading, tone.gold), text(summary, body, tone.ink)],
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
            { width: 128, justify: "center", offset: [x * width - 64, y * height - 16] },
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
            element: { tag: "section", label: say.title },
          }),
        ],
        { width, height, align: "start", justify: "start" },
      );
    },
  });
  return null;
}
