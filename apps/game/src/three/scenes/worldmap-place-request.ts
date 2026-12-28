import type { HexPosition } from "@bibliothecadao/types";

export const PLACE_VIEW_REQUEST_EVENT = "placeViewRequest";

export const requestPlaceView = (places: readonly HexPosition[]): void => {
  window.dispatchEvent(new CustomEvent<readonly HexPosition[]>(PLACE_VIEW_REQUEST_EVENT, { detail: places }));
};
