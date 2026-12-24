import { settledGraphics } from "../render-profile";
import { modelPath } from "./model-url";

export const inLowFolder = (file: string): string => file.replace(/([^/]+)$/, "low/$1");

export const qualityModelPath = (file: string): string =>
  modelPath(settledGraphics()?.profile.lightModels ? inLowFolder(file) : file);
