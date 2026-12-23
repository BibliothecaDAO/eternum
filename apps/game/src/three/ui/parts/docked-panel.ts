import type { UiLook } from "../ui-look";
import { column, stack, type UiBox, type UiChildren, type UiElement } from "../ui-node";
import type { UiPageSize } from "./page";

interface DockedPanelOptions {
  label: string;
  body: (width: number) => UiChildren;
  width: number;
  gap?: number;
  at?: "side" | "foot";
  attributes?: UiElement["attributes"];
}

const ROOM = 8;
const GAP = 14;
const EDGE = { phone: 10, desktop: 40 } as const;

export const dockedPanelOf =
  ({ surface, frame }: UiLook) =>
  ({ label, body, width: widest, gap = GAP, at = "side", attributes }: DockedPanelOptions, page: UiPageSize): UiBox => {
    const { width, height, phone } = page;
    const pad = frame.card.edge + ROOM;
    const edge = phone ? EDGE.phone : EDGE.desktop;
    const atFoot = phone || at === "foot";
    const wide = phone ? width - 2 * edge : Math.min(widest, width - 2 * edge);
    const panel = column(body(wide - 2 * pad), {
      width: wide,
      gap,
      pad: [pad, pad, pad, pad],
      paint: surface.card.rest,
      element: { tag: "section", label, attributes },
    });
    return stack([panel], {
      width,
      height,
      align: atFoot ? "end" : "center",
      justify: atFoot ? "center" : "end",
      pad: [0, edge, atFoot ? EDGE.phone : 0, edge],
    });
  };
