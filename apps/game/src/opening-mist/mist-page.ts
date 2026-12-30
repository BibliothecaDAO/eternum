import type { MistNews, MistOrder } from "./mist-worker";

declare const MIST_WORKER: string;
declare const MIST_OPENING: string;

const root = document.documentElement;
const shell = document.getElementById("boot-shell")!;
const mistCanvas = shell.querySelector<HTMLCanvasElement>(".boot-shell__mist")!;
const meter = shell.querySelector('[role="meter"]')!;
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const drawsApart = "transferControlToOffscreen" in mistCanvas;

const isOpen = (): boolean => {
  const { bootState, bootCover } = root.dataset;
  return bootCover === undefined && (bootState === "app-loading" || bootState === "app-ready");
};
const isLeaving = (): boolean => "opens" in shell.dataset;
const shareLoaded = (): number => Number(root.style.getPropertyValue("--boot-share"));
const mistSize = () => ({
  width: Math.round(innerWidth * devicePixelRatio),
  height: Math.round(innerHeight * devicePixelRatio),
});

const startMist = () => {
  if (!drawsApart) return null;
  const url = URL.createObjectURL(new Blob([MIST_WORKER], { type: "text/javascript" }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.onerror = stopMist;
  worker.onmessage = ({ data }: MessageEvent<MistNews>) => {
    if (data === "cleared") {
      shell.dataset.mist = "gone";
      stopMist();
    } else if (isLeaving()) stopMist();
    else if (!isStill) shell.dataset.mist = "";
  };
  const canvas = mistCanvas.transferControlToOffscreen();
  const order = (asked: MistOrder, given: Transferable[] = []) => worker.postMessage(asked, given);
  order({ canvas, isStill, ...mistSize() }, [canvas]);
  return { order, stop: () => worker.terminate() };
};

function stopMist(): void {
  mist?.stop();
  mist = null;
  mistCanvas.remove();
}

let mist = startMist();

const follow = (): void => {
  if (!shell.isConnected) return;
  const opens = isOpen();
  const share = shareLoaded();
  meter.setAttribute("aria-valuenow", String(Math.round(share * 100)));
  mist?.order({ share });
  if (opens === isLeaving()) return;
  if (opens) {
    shell.dataset.opens = "";
    if (navigator.userActivation?.hasBeenActive) document.dispatchEvent(new Event(MIST_OPENING));
    if (isStill) stopMist();
  } else delete shell.dataset.opens;
  if (!opens && !mistCanvas.isConnected) delete shell.dataset.mist;
  mist?.order({ opens });
};

follow();
new MutationObserver(follow).observe(root, {
  attributes: true,
  attributeFilter: ["style", "data-boot-cover", "data-boot-state"],
});
addEventListener("resize", () => {
  mist?.order(mistSize());
});
