import type { AnyRouter } from "@tanstack/react-router";

/** The address of the page on screen. The router's location already names the next page while that one loads. */
export function shownPathname({ matches }: AnyRouter["state"]) {
  return matches.at(-1)?.pathname;
}
