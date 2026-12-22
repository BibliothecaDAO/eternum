import type { PartSamples } from "./gallery";

export const paragraphSamples: PartSamples = ({ kit, iconUrl, width }) => [
  ...(["body", "label"] as const).map((role) =>
    kit.paragraph({
      role,
      width,
      parts: [
        "Words, then ",
        { bold: "bold ones" },
        ", a name ",
        { word: "in its colour", tint: "gold" },
        " and a ",
        { link: "link to follow", href: "/lab", iconUrl },
        ", long enough to fold onto a second line.",
      ],
    }),
  ),
  kit.paragraph({
    width,
    parts: ["Words that open something ", { word: "when pressed", tint: "accent" }],
    press: () => undefined,
  }),
];
