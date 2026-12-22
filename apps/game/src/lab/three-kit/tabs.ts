import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import type { PartSamples } from "./gallery";

const FACES = ["plain", "boxed", "underlined", "column", "doors"] as const;

export const tabsSamples: PartSamples = ({ kit, iconUrl, hold, width }) =>
  FACES.map((face) => {
    const [view, showView] = hold<string>(`${face}-view`, "first");
    const [kind, chooseKind] = hold<string>(`${face}-kind`, "second");
    const [depth, chooseDepth] = hold<string>(`${face}-depth`, "first");
    return column(
      [
        kit.tabs({
          face,
          label: "Views",
          chosen: view,
          choose: showView,
          choices: [
            { key: "first", label: "First", badge: {} },
            { key: "second", label: "Second", iconUrl, tint: "good", badge: { word: "3" } },
            { key: "third", label: "Third", iconUrl, disabled: true },
            { key: "fourth", label: "Fourth" },
          ],
        }),
        kit.tabs({
          face,
          label: "Kinds",
          chosen: kind,
          choose: chooseKind,
          choices: [
            { key: "first", label: "First", iconUrl, wordless: true, badge: { word: "3" } },
            { key: "second", label: "Second", iconUrl, wordless: true },
          ],
        }),
        kit.tabs({
          face,
          label: "Depths",
          chosen: depth,
          choose: chooseDepth,
          choices: [
            { key: "first", label: "First", line: "Lit" },
            { key: "second", label: "Second", line: words.launcherIslands.closed, disabled: true },
          ],
        }),
      ],
      { width, gap: 12, align: "start" },
    );
  });
