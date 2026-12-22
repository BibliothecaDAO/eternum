import { column } from "@/three/ui/ui-node";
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
