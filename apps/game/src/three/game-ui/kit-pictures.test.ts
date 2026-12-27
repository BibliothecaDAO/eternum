import { expect, it } from "vitest";

import { row } from "@/three/ui/ui-node";

import { kitPictures } from "./kit-pictures";

it("draws a picture asked for before the interface stands once it does, with the interface standing then", async () => {
  const picture = {} as ImageData;
  const asked = kitPictures.draw(row([]), { width: 2, height: 1 });
  const leave = kitPictures.stand(async () => picture);
  expect(await asked).toBe(picture);
  leave();

  const next = {} as ImageData;
  const later = kitPictures.draw(row([]), { width: 2, height: 1 });
  const leaveNext = kitPictures.stand(async () => next);
  expect(await later).toBe(next);
  leaveNext();
});
