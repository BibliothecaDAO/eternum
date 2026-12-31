import type { FileRoutesById } from "@/routeTree.gen";

export type Theme = "dark" | "light" | "system";

export const THEME_STORAGE_KEY = "vite-ui-theme";

const SITE_ROUTES: Array<keyof FileRoutesById> = ["/", "/games/", "/games/$slug", "/blitz", "/eternum"];

/** The public website's pages, which are always dark. The other pages follow the visitor's choice. */
export function isSiteRoute(routeId: string) {
  return SITE_ROUTES.some((siteRoute) => siteRoute === routeId);
}

export function drawnTheme(routeId: string, chosen: Theme, prefersDark: boolean) {
  if (isSiteRoute(routeId)) return "dark";
  if (chosen === "system") return prefersDark ? "dark" : "light";
  return chosen;
}

/** The script that sets the theme before the first paint, on the page the server sends. */
export function firstPaintScript(routeId: string) {
  if (isSiteRoute(routeId)) return "document.documentElement.classList.add('dark');";

  return `(() => {
    const theme = localStorage.getItem('${THEME_STORAGE_KEY}');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldUseDark =
      theme === 'dark' || theme === null || (theme === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', shouldUseDark);
  })();`;
}
