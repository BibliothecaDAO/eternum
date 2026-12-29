import { readFileSync } from "node:fs";

export const mountBootShell = () => {
  const page = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
  return document.body.appendChild(page.getElementById("boot-shell")!);
};

export const unmountBootShell = () => {
  document.getElementById("boot-shell")!.remove();
  document.documentElement.style.removeProperty("--boot-share");
};

export const loadingPlace = () =>
  document.documentElement.dataset.bootCover === "opening"
    ? document.querySelector('#boot-shell [role="meter"]')?.getAttribute("aria-label")
    : undefined;
