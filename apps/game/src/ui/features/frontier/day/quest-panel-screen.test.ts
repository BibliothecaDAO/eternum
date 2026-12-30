import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";

import { questPanel } from "./quest-panel-screen";

beforeEach(giveTestPageAnInterfaceSurface);

it.each([true, false])("stands on a plate of its own over the map, on a phone (%s) and a computer", (phone) => {
  const look = hudLook("frontier", phone);
  const drawn = questPanel(
    {
      tint: "good",
      pictureUrl: "/lion.webp",
      kicker: "Quest",
      title: "Map",
      label: "Quest: Map",
      controls: [],
      attributes: {},
      body: [],
    },
    look,
    phone ? 344 : 900,
  );
  expect(drawn.paint?.rendered?.url).toBe(look.surface.sheet.rest.rendered?.url);
  expect(drawn.element?.label).toBe("Quest: Map");
});
