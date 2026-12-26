import type { MistNews, MistOrder } from "./mist-worker";

declare const MIST_WORKER: string;

const root = document.documentElement;
const shell = document.getElementById("boot-shell")!;
const canvas = shell.querySelector("canvas")!;
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;

const isOpen = (): boolean => {
  const { bootState, bootCover } = root.dataset;
  return bootCover === undefined && (bootState === "app-loading" || bootState === "app-ready");
};
const shareLoaded = (): number => Number(root.style.getPropertyValue("--boot-share"));
const canvasSize = () => ({
  width: Math.round(innerWidth * devicePixelRatio),
  height: Math.round(innerHeight * devicePixelRatio),
});

const startWorker = (): Worker | null => {
  if (!("transferControlToOffscreen" in canvas)) return null;
  const worker = new Worker(URL.createObjectURL(new Blob([MIST_WORKER], { type: "text/javascript" })));
  worker.onmessage = ({ data }: MessageEvent<MistNews>) => {
    const isLate = data === "drawn" && "opens" in shell.dataset;
    if (isLate || data === "cleared") stopDrawing();
    if (data === "cleared") shell.dataset.mist = "gone";
    else if (!isLate && !isStill) shell.dataset.mist = data === "whole" ? "whole" : "";
  };
  const drawing = canvas.transferControlToOffscreen();
  worker.postMessage({ canvas: drawing, isStill, ...canvasSize() } satisfies MistOrder, [drawing]);
  return worker;
};

let worker = startWorker();
const order = (asked: MistOrder): void => worker?.postMessage(asked);

const stopDrawing = (): void => {
  worker?.terminate();
  worker = null;
  canvas.remove();
};

const follow = (): void => {
  const opens = isOpen();
  order({ share: shareLoaded() });
  if (opens === "opens" in shell.dataset) return;
  if (opens) shell.dataset.opens = "";
  else delete shell.dataset.opens;
  if (!opens && !canvas.isConnected) delete shell.dataset.mist;
  order({ opens });
};

follow();
new MutationObserver(follow).observe(root, {
  attributes: true,
  attributeFilter: ["style", "data-boot-cover", "data-boot-state"],
});
addEventListener("resize", () => order(canvasSize()));
