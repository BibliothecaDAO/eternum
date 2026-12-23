import type { UiLook } from "../ui-look";
import { column, row, text, type UiBox, type UiChildren, type UiNode, type UiPress } from "../ui-node";
import { plateOf } from "./plate";

type VerbKind = "primary" | "secondary" | "danger";
type DrawButton = (
  label: string,
  press: UiPress,
  options: { kind: VerbKind | "quiet"; disabled?: boolean; busy?: string; focusWhen?: string },
) => UiBox;
type DrawWindow = (window: {
  title: string;
  body: UiChildren;
  actions: UiChildren;
  width: number;
  maxHeight: number;
  attributes: Readonly<Record<string, string>>;
}) => UiBox;

interface ConfirmOptions {
  title: string;
  lines?: readonly string[];
  loss?: UiNode;
  verb: string;
  keepWord: string;
  kind: VerbKind;
  keep: () => void;
  act: () => void;
  busy?: string;
  window?: { width: number; maxHeight: number };
}

const ASKS = { role: "alertdialog" };

export const confirmOf =
  (look: UiLook, button: DrawButton, frame: DrawWindow) =>
  ({ title, lines = [], loss, verb, keepWord, kind, keep, act, busy, window }: ConfirmOptions): UiBox => {
    const { type, tone } = look;
    const said = [
      ...lines.map((line) => text(line, type.body, window ? tone.muted : tone.ink, { element: { tag: "p" } })),
      loss,
    ];
    const verbs = [
      button(keepWord, keep, { kind: "quiet", disabled: busy !== undefined, focusWhen: title }),
      button(verb, act, { kind, busy }),
    ];
    if (window) return frame({ ...window, title, body: [column(said, { gap: 8 })], actions: verbs, attributes: ASKS });
    const isLoss = kind === "danger";
    const edge = look.frame.sheet;
    return plateOf(look)(
      column(
        [
          column(
            [text(title, look.windowTitle(0), isLoss ? tone.bad : tone.gold, { element: { tag: "h2" } }), ...said],
            {
              gap: 8,
              pad: [edge + 10, edge + 10, 16, edge + 10],
            },
          ),
          column([], { height: 1, paint: { fill: tone.divider } }),
          row(verbs, { gap: 8, justify: "end", wrap: true, pad: [12, edge + 6, edge + 6, edge + 6] }),
        ],
        { element: { tag: "section", label: title, attributes: ASKS } },
      ),
      { edge: isLoss ? "bad" : "gold" },
    );
  };
