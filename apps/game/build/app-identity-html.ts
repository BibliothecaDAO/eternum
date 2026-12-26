import type { Plugin } from "vite";
import { linkPreviewUrl } from "./link-preview";
import { APP_ADDRESS } from "../src/config/app-address";
import { GRAPHICS_POWER } from "../src/three/graphics-chip";
import { OPENING_MARK, REALMS_MARK } from "../src/ui/design-system/icon-meaning";

export const appIdentity = (devEnvironment: boolean) => {
  const icons = devEnvironment ? "game-dev-" : "game-";
  return {
    name: devEnvironment ? "Realms dev" : "Realms",
    description: "Build your Realm, explore a new map each day, and fight for the Deep.",
    icon: (file: string) => `/images/${icons}${file}`,
    linkPreview: linkPreviewUrl(devEnvironment),
  };
};

export const appIdentityHtml = (identity: ReturnType<typeof appIdentity>) =>
  ({
    name: "app-identity-html",
    transformIndexHtml: {
      order: "pre" as const,
      handler: (html: string) =>
        html
          .replace("<title>Realms</title>", `<title>${identity.name}</title>`)
          .replaceAll("%APP_DESCRIPTION%", identity.description)
          .replaceAll("/images/game-", identity.icon(""))
          .replaceAll("%LINK_PREVIEW%", identity.linkPreview)
          .replaceAll("%APP_ADDRESS%", APP_ADDRESS)
          .replaceAll("%BOOT_LOCKUP_SRC%", REALMS_MARK.lettered)
          .replaceAll("%BOOT_MARK_SRC%", OPENING_MARK)
          .replaceAll("%GRAPHICS_POWER%", GRAPHICS_POWER),
    },
  }) satisfies Plugin;
