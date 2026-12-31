import { expect, it } from "vitest";
import { iconMeanings, iconDefinition, iconUrl } from "@/ui/design-system/icon-meaning";
import { courtIcon } from "./court-icons";

it.each(
  iconMeanings.filter((name) =>
    ["Controls", "Places", "Statuses", "Actions", "Shell"].includes(iconDefinition(name).family),
  ),
)("draws %s as a Court vector", (name) => {
  const svg = decodeURIComponent(courtIcon(name));
  expect(svg).toMatch(/^data:image\/svg\+xml,.*<path [^>]*d="M[^"]+"/);
});
it.each(
  iconMeanings.filter((name) =>
    ["Troops", "Beasts", "Orders", "Aspects", "Brands", "Relics", "Shop"].includes(iconDefinition(name).family),
  ),
)("keeps the original art for %s", (name) => {
  expect(courtIcon(name, 128)).toBe(iconUrl(name, 128));
});
