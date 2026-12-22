import { expect, it } from "vitest";

import { dockedPanel } from "../ui-kit";
import { nonEmpty } from "@/testing/non-empty";
import type { UiBox } from "../ui-node";

const PHONE = { width: 390, height: 844, phone: true };
const DESKTOP = { width: 1440, height: 900, phone: false };

const stand = (page: typeof PHONE, at?: "side" | "foot") => {
  const inside: number[] = [];
  const body = (width: number) => {
    inside.push(width);
    return [];
  };
  const { align, justify, pad, children } = dockedPanel({ label: "Shop", body, width: 420, at }, page);
  const [panel] = nonEmpty(children) as UiBox[];
  return { align, justify, pad, width: panel!.width, inside, said: panel!.element };
};

it("stands at the side of a computer, or at its foot when asked", () => {
  expect(stand(DESKTOP)).toEqual({
    align: "center",
    justify: "end",
    pad: [0, 40, 0, 40],
    width: 420,
    inside: [392],
    said: { tag: "section", label: "Shop", attributes: undefined },
  });
  expect(stand(DESKTOP, "foot")).toMatchObject({ align: "end", justify: "center", pad: [0, 40, 10, 40] });
});

it("takes a phone's whole width at its foot", () => {
  expect(stand(PHONE)).toMatchObject({ align: "end", justify: "center", width: 370, inside: [342] });
});
