import { column, row } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

export const typingFieldSamples: PartSamples = ({ kit, iconUrl, width, hold }) => {
  const [value, onType] = hold("typing-field", "");
  const field = { label: "A field", value, onType };
  return [
    column([kit.typingField({ ...field, placeholder: "Type here", iconUrl, hint: "What it is for." })], { width }),
    column([kit.typingField({ ...field, placeholder: "Named inside", labelUnseen: true })], { width }),
    column([kit.typingField({ ...field, error: "It was refused." })], { width }),
    column([kit.typingField({ ...field, value: "Out of reach", disabled: true })], { width }),
  ];
};

export const codeBoxesSamples: PartSamples = ({ kit, width, hold }) => {
  const [value, onType] = hold("code", "123");
  const boxes = { label: "Code", value, length: 6, most: width, onType };
  return [
    kit.codeBoxes({ ...boxes, refused: false }),
    kit.codeBoxes({ ...boxes, refused: true }),
    kit.codeBoxes({ ...boxes, refused: false, disabled: true }),
  ];
};

export const sizeRowSamples: PartSamples = ({ kit, width, hold }) => {
  const [value, onSize] = hold("size", 1200);
  const words = { fewer: "Fewer", more: "More", max: "Max" };
  const size = { words, value, most: 5_000, onSize };
  return [
    column([kit.sizeRow({ ...size, label: "Mouse" })], { width }),
    column([kit.sizeRow({ ...size, label: "Finger", touch: true })], { width }),
    column([kit.sizeRow({ ...size, label: "In hundreds, short of the most", step: 100, max: 4_000 })], { width }),
    column([kit.sizeRow({ ...size, label: "Out of reach", value: 0, most: 0, disabled: true })], { width }),
  ];
};

export const slideSamples: PartSamples = ({ kit, width, hold }) => {
  const [value, onSize] = hold("slide", 60);
  const set = { value, most: 100, onSize };
  return [
    row([kit.slide({ ...set, label: "Mouse" })], { width }),
    row([kit.slide({ ...set, label: "Finger", touch: true })], { width }),
    row([kit.slide({ ...set, label: "Waiting", disabled: true })], { width }),
  ];
};
