import type { HexPosition } from "@bibliothecadao/types";

export const PLACE_VIEW_REQUEST_EVENT = "placeViewRequest";

export interface PlaceViewRequest {
  places: readonly HexPosition[];
  staysWhenInSight: boolean;
}

const request = (detail: PlaceViewRequest): void => {
  window.dispatchEvent(new CustomEvent<PlaceViewRequest>(PLACE_VIEW_REQUEST_EVENT, { detail }));
};

export const requestPlaceView = (place: HexPosition): void => request({ places: [place], staysWhenInSight: false });

export const requestCoveredPlacesView = (places: readonly HexPosition[]): void =>
  request({ places, staysWhenInSight: true });
