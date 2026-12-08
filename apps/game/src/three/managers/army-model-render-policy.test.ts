import { expect, it } from "vitest";
import { resolveRenderableBaseModel } from "./army-model-render-policy";
import { nonEmpty } from "@/testing/non-empty";

it("resolveRenderableBaseModel holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveRenderableBaseModel>, unknown][] = [
    [
      "keeps previous renderable model while desired model is still loading",
      [
        {
          hasActiveCosmetic: false,
          desiredModel: "Boat",
          previousRenderableModel: "Knight",
          isDesiredModelLoaded: false,
          isPreviousModelLoaded: true,
        },
      ],
      "Knight",
    ],
    [
      "switches to desired model once it is loaded",
      [
        {
          hasActiveCosmetic: false,
          desiredModel: "Boat",
          previousRenderableModel: "Knight",
          isDesiredModelLoaded: true,
          isPreviousModelLoaded: true,
        },
      ],
      "Boat",
    ],
    [
      "clears base model when cosmetic is active",
      [
        {
          hasActiveCosmetic: true,
          desiredModel: "Boat",
          previousRenderableModel: "Knight",
          isDesiredModelLoaded: true,
          isPreviousModelLoaded: true,
        },
      ],
      null,
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveRenderableBaseModel(...input), rule).toEqual(expected);
  }
});
