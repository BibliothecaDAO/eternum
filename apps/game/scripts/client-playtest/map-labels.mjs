export const LABELS_LAYER = '[data-game-layer="labels"]';

export const LABEL_PARTS_TAKING_A_PRESS = `[...document.querySelectorAll('${LABELS_LAYER}, ${LABELS_LAYER} *')]
  .filter((part) => getComputedStyle(part).pointerEvents !== "none")`;

export const labelFace = (key, match = "=") => `[data-map-label${match}"${key}"] [data-label-face]`;

export const labelFaces = (kind) => labelFace(`${kind}:`, "^=");

export const labelCount = (key) => `[data-map-label="${key}"] [data-strength]`;

export const KEY_OF_FACE = `((face) => face.closest("[data-map-label]").dataset.mapLabel)`;

export const boxOfFace = (face) =>
  `((face) => (face && face.getClientRects().length > 0 ? face.getBoundingClientRect() : null))(${face})`;

const ABOVE_THE_FEET_PX = 20;

export const tileOfFace = (face, belowPx) => `((face) => {
  if (!face || face.getClientRects().length === 0) return null;
  const box = face.getBoundingClientRect();
  const atFeet = face.dataset.labelFace === "token" && face.closest("[data-map-label]").hasAttribute("data-at-feet");
  const y = face.dataset.labelFace === "model" ? box.bottom - box.height/2 : atFeet ? box.top - ${ABOVE_THE_FEET_PX} : box.bottom + ${belowPx};
  return [Math.round(box.left + box.width / 2 - innerWidth / 2), Math.round(y - innerHeight / 2)];
})(${face})`;
