import type { MarkNews, MarkOrder } from "./mark-worker";
import type { MistNews, MistOrder } from "./mist-worker";

declare const MIST_WORKER: string;
declare const MARK_WORKER: string;

const root = document.documentElement;
const shell = document.getElementById("boot-shell")!;
const mistCanvas = shell.querySelector<HTMLCanvasElement>(".boot-shell__mist")!;
const markCanvas = shell.querySelector<HTMLCanvasElement>(".boot-shell__mark canvas")!;
const isStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
const drawsApart = "transferControlToOffscreen" in mistCanvas;
const SHARPEST_MARK = 2;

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
const markSize = () => ({ pixels: Math.round(markCanvas.clientHeight * Math.min(devicePixelRatio, SHARPEST_MARK)) });

const startWorker = <Order, News>(script: string, hear: (news: News) => void) => {
  const worker = new Worker(URL.createObjectURL(new Blob([script], { type: "text/javascript" })));
  worker.onmessage = ({ data }: MessageEvent<News>) => hear(data);
  return {
    order: (asked: Order, given: Transferable[] = []) => worker.postMessage(asked, given),
    stop: () => worker.terminate(),
  };
};

const startMist = () => {
  if (!drawsApart) return null;
  const drawing = startWorker<MistOrder, MistNews>(MIST_WORKER, (news) => {
    if (news === "slow") return mark?.order({ rests: true });
    const isLate = news === "drawn" && isLeaving();
    if (isLate || news === "cleared") stopMist();
    if (news === "cleared") shell.dataset.mist = "gone";
    else if (!isLate && !isStill) shell.dataset.mist = "";
  });
  const canvas = mistCanvas.transferControlToOffscreen();
  drawing.order({ canvas, isStill, ...mistSize() }, [canvas]);
  return drawing;
};

const startMark = () => {
  if (!drawsApart || isStill) return null;
  const drawing = startWorker<MarkOrder, MarkNews>(MARK_WORKER, (news) => {
    if (news === "gone" || isLeaving()) stopMark();
    else shell.dataset.mark = "drawn";
  });
  const canvas = markCanvas.transferControlToOffscreen();
  const box = markCanvas.clientHeight / markCanvas.parentElement!.clientHeight;
  const mark = new URL(markCanvas.dataset.drawnFrom!, location.href).href;
  drawing.order({ canvas, mark, box, ...markSize() }, [canvas]);
  shell.dataset.mark = "unlit";
  return drawing;
};

let mist = startMist();
let mark = startMark();

const stopMist = (): void => {
  mist?.stop();
  mist = null;
  mistCanvas.remove();
};

const stopMark = (): void => {
  mark?.stop();
  mark = null;
  markCanvas.remove();
  delete shell.dataset.mark;
};

const follow = (): void => {
  const opens = isOpen();
  const share = shareLoaded();
  mist?.order({ share });
  mark?.order({ share });
  if (opens === isLeaving()) return;
  if (opens) shell.dataset.opens = "";
  else delete shell.dataset.opens;
  if (!opens && !mistCanvas.isConnected) delete shell.dataset.mist;
  mist?.order({ opens });
  mark?.order({ opens });
};

follow();
new MutationObserver(follow).observe(root, {
  attributes: true,
  attributeFilter: ["style", "data-boot-cover", "data-boot-state"],
});
addEventListener("resize", () => {
  mist?.order(mistSize());
  mark?.order(markSize());
});
