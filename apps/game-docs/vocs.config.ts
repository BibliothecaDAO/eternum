import { defineConfig, type SidebarItem } from "vocs";
import { docsAliases, publicDir } from "./paths";
import llmTxtPlugin from "./vite-plugin-llm-txt.mjs";
import { labelledTables } from "./docs/utils/labelled-tables";
import BRAND from "./docs/brand.gen.json";
import { linkPreviewUrl } from "../game/build/link-preview";
import { isDevEnvironment } from "../game/src/shell/frame/environment";
import SIDEBAR from "./sidebar.json";

interface SidebarSourceNode {
  readonly text: string;
  readonly link?: string;
  readonly collapsed?: boolean;
  readonly items?: readonly SidebarSourceNode[];
}

const toVocsSidebarItem = (node: SidebarSourceNode): SidebarItem => ({
  text: node.text,
  ...(node.collapsed ? { collapsed: node.collapsed } : {}),
  ...(node.link ? { link: node.link } : {}),
  ...(node.items ? { items: node.items.map(toVocsSidebarItem) } : {}),
});

/** The brand's colours and marks, written from the game's token file (apps/game/src/brand/surfaces.ts). */
const color = BRAND.colors;
const alpha = (hex: string, opacity: number) =>
  `rgba(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")}, ${opacity})`;

/**
 * The site's paths on this machine, given to Vite by a plugin hook. Vocs ships its whole config in the site's bundle,
 * so a value that only means something on the building machine stays out of it: a hook ships as its source text
 * (scripts/vocs-config-boundary.test.mjs holds the shipped config to this). Only `vocs dev` serves the game's public
 * folder (the pages' images); a build copies none of it, and scripts/ship-referenced-assets.mjs ships what pages name.
 */
const docsPaths = {
  name: "docs-paths",
  config: (_config: unknown, { command }: { command: string }) => ({
    resolve: { alias: docsAliases },
    ...(command === "serve" ? { publicDir } : {}),
  }),
};

export default defineConfig({
  vite: {
    server: {
      allowedHosts: true,
    },
    plugins: [docsPaths, llmTxtPlugin()],
    css: {
      devSourcemap: true,
    },
  },

  markdown: {
    rehypePlugins: [labelledTables],
  },

  description: "Realms Docs — your account, onchain games starting with Frontier, and live game data",
  iconUrl: BRAND.marks.small,
  logoUrl: BRAND.marks.small,
  // The game's link preview, served by the environment's own app: the deployment sets the build constant the client's
  // build reads (VITE_PUBLIC_ENVIRONMENT), and a build without it is a dev build, as the client's is.
  ogImageUrl: linkPreviewUrl(isDevEnvironment(process.env.VITE_PUBLIC_ENVIRONMENT)),
  theme: {
    colorScheme: "dark",
    variables: {
      color: {
        background: color.ground,
        background2: color.plate,
        background3: color.plate,
        background4: color.plate2,
        background5: color.line,
        backgroundAccent: color.gold2,
        backgroundAccentHover: color.gold,
        backgroundAccentText: color.ink,
        backgroundDark: color.ground,
        border: alpha(color.gold2, 0.22),
        border2: alpha(color.gold2, 0.36),
        borderAccent: color.gold2,
        heading: color.cream,
        text: color.cream,
        text2: color.muted,
        text3: color.muted,
        text4: color.line2,
        textAccent: color.gold2,
        textAccentHover: color.gold,
        title: color.cream,
        noteBackground: alpha(color.ground, 0.92),
        noteBorder: alpha(color.gold2, 0.24),
        noteText: color.muted,
        codeBlockBackground: color.ground,
        codeInlineBackground: alpha(color.gold2, 0.09),
        codeInlineBorder: alpha(color.gold2, 0.22),
        codeInlineText: color.gold2,
        hr: alpha(color.gold2, 0.2),
        link: color.gold2,
        linkHover: color.gold,
        tableBorder: alpha(color.gold, 0.18),
        tableHeaderBackground: alpha(color.plate2, 0.92),
        tableHeaderText: color.gold,
      },
    },
  },
  title: "Realms Docs",
  sidebar: (SIDEBAR as readonly SidebarSourceNode[]).map(toVocsSidebarItem),
});
