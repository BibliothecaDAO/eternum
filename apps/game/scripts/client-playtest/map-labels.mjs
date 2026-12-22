export const LABELS_LAYER = '[data-game-layer="labels"]';

export const labelFace = (key, match = "=") => `[data-map-label${match}"${key}"] [data-label-face]`;

export const labelFaces = (kind) => labelFace(`${kind}:`, "^=");

export const labelCount = (key) => `[data-map-label="${key}"] [data-count]`;

export const KEY_OF_FACE = `((face) => face.closest("[data-map-label]").dataset.mapLabel)`;

export const boxOfFace = (face) =>
  `((face) => (face && face.getClientRects().length > 0 ? face.getBoundingClientRect() : null))(${face})`;
