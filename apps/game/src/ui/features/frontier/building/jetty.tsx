import { Cast } from "@/three/terrain/pond-fishing";
import { visitRealm } from "@/three/scenes/realm-visit";
import { useLayoutEffect, useReducer, useState } from "react";
import { useFramePart } from "@/hooks/use-frame-part";
import { fishName, fishTraits, fishButtons } from "./building-screen";
import { fishOnCard, lakeChoices } from "./use-fishing";
import { FishingLine } from "./fishing-line";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import {
  caughtSpecies,
  fishShare,
  type StandingPlot,
  readRealmBoard,
  readPlaceRules,
  type Angler,
  type PlaceFill,
} from "@bibliothecadao/eternum";
import { FISH } from "@bibliothecadao/types";
import { formatBps } from "../build/place-gain";

const say = words.fishing;
const list = { tag: "div", attributes: { "data-jetty-list": "" } } as const;

interface Visit {
  angler: Angler;
  pond: StandingPlot;
  fill: PlaceFill;
  leave: () => void;
}

export function Jetty({ angler, pond, fill, leave }: Visit) {
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [line] = useState(() => new FishingLine(angler, pond, redraw, leave));
  const [book, setBook] = useState(false);
  useLayoutEffect(() => {
    const unmount = line.mount();
    const exit = visitRealm({
      start(scene, surface, ponds) {
        const cast = new Cast(scene, surface, ponds, pond);
        return {
          view: (camera) => cast.viewFromJetty(camera.aspect),
          frame: (camera) => cast.frameJetty(camera),
          step: (reduced) => cast.step(line.step(performance.now()), reduced),
          dispose: () => cast.dispose(),
        };
      },
      leave: line.leave,
    });
    return () => {
      exit();
      unmount();
    };
  }, [line, pond]);
  useFramePart("visit", { build: (space) => jettyView(space, line, fill, book, () => setBook(!book)) });
  return null;
}

function cue(line: FishingLine) {
  switch (line.phase.kind) {
    case "ready":
      return say.cast;
    case "aiming":
      return "";
    case "waiting":
    case "nibble":
      return say.wait;
    case "bite":
      return line.busy ? say.hooked : say.tap;
    case "tug":
      return line.phase.ring === "red" ? say.pause : say.reel;
    case "missed":
      return line.early ? say.early : say.missed;
    default:
      return "";
  }
}

function jettyView(
  { look, width, height }: FrameSpace,
  line: FishingLine,
  fill: PlaceFill,
  book: boolean,
  toggle: () => void,
) {
  const { button, panel, notice } = kitOf(look);
  const { type, tone } = look;
  const { angler, phase, failure } = line;
  const rules = readPlaceRules(angler.store, angler.realm.game_id);
  const realmBoard = readRealmBoard(angler.store, angler.realm);
  const gain = (species: number) => formatBps(fishShare(rules, realmBoard, line.pond, { species }));
  const known = caughtSpecies(angler);
  const found = FISH.map((fish, i) => (known & (1 << i) ? fish.name : null));
  const label = cue(line);
  const waiting = phase.kind === "landed" && line.waiting;
  const board = column(
    [
      row([text(words.places[fill.of](fill), type.strong, tone.gold)], { justify: "center" }),
      button(say.book(found.filter(Boolean).length, FISH.length), toggle, { size: "small" }),
      book &&
        !("fish" in phase) &&
        column(
          found.map((name, i) =>
            row(
              [
                text(name ?? "?", type.label, name ? tone.ink : tone.muted),
                text(gain(i + 1), type.labelStrong, tone.gold),
              ],
              { justify: "between", gap: 12, pad: [4, 0, 4, 0] },
            ),
          ),
          { gap: 2, element: list, scroll: { maxHeight: height * 0.4 } },
        ),
    ],
    { gap: 6 },
  );
  const caught = "fish" in phase && fishOnCard(rules, realmBoard, line.pond, phase.fish);
  const catchLabel =
    caught &&
    panel({
      face: "strip",
      pad: [10, 16, 10, 16],
      body: [
        line.fresh && text(say.landed, type.caps, tone.gold),
        text(fishName(caught), type.heading, tone.ink),
        text(fishTraits(caught), type.labelStrong, tone.ink),
      ],
      align: "center",
      gap: 4,
    });
  const sideways = width > height && height < 540;
  const swap =
    waiting &&
    column(
      [
        text(say.choose, type.strong, tone.gold),
        fishButtons(
          lakeChoices(rules, realmBoard, line.pond, (pond, room) => void line.swap(pond, room)),
          line.busy,
          look,
        ),
        button(say.release, () => line.finish(false), { disabled: line.busy }),
      ],
      {
        width: Math.min(360, sideways ? width / 2 - 36 : width - 48),
        gap: 4,
        element: list,
        scroll: { maxHeight: sideways ? height - 44 : height * 0.5 },
      },
    );
  const layout = sideways && swap ? row : column;
  return layout(
    [
      column(
        [
          row(
            [
              button(words.leave, line.leave),
              !waiting && panel({ face: "strip", body: [board], pad: [10, 12, 10, 12] }),
            ],
            {
              align: "start",
              justify: "between",
            },
          ),

          column(
            [
              catchLabel,
              failure
                ? notice({ tint: failure.refused ? "muted" : "bad", line: failure.reason, urgent: !failure.refused })
                : label &&
                  panel({
                    face: "strip",
                    edge: phase.kind === "bite" ? "gold" : undefined,
                    body: [text(label, type.control, phase.kind === "bite" ? tone.gold : tone.ink)],
                    align: "center",
                    gap: 6,
                    pad: [12, 20, 12, 20],
                  }),
            ],
            { align: "center", gap: 8 },
          ),
        ],
        { gap: 8, grow: sideways && swap ? 1 : undefined },
      ),
      swap &&
        row([panel({ face: "pane", body: [swap], pad: [10, 12, 10, 12] })], {
          justify: "center",
          grow: sideways ? 1 : undefined,
        }),
    ],
    {
      justify: "between",
      width,
      height,
      pad: [12, 12, sideways ? 12 : 28, 12],
      element: { tag: "section", attributes: { "data-fishing": phase.kind === "tug" ? phase.ring : phase.kind } },
    },
  );
}
