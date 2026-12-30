import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("preloads the inline faces and allows pinch zoom outside the game canvas", () => {
  const html = readFileSync("index.html", "utf8");
  const page = new DOMParser().parseFromString(html, "text/html");
  const fonts = [...page.querySelectorAll('link[rel="preload"][as="font"]')].map((link) => link.getAttribute("href"));
  expect(fonts).toHaveLength(2);
  expect(fonts).toEqual([...html.matchAll(/src: url\("([^"]+\.woff2)"\)/g)].map((match) => match[1]));
  expect(page.querySelector('meta[name="viewport"]')!.getAttribute("content")).toBe(
    "width=device-width, initial-scale=1, viewport-fit=cover",
  );
  const css = readFileSync("src/index.css", "utf8");
  expect(css).toMatch(/#main-canvas\s*\{[^}]*touch-action: none/);
  expect(css).not.toMatch(/scene-viewport[^{]*\{[^}]*touch-action: none/);
});
