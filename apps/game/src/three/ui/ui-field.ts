import { formatTypedNumber } from "@bibliothecadao/types";

import { readTypedAmount } from "@/utils/typed-amount";

import { FINGER_PRESS, type UiLook } from "./ui-look";
import {
  column,
  image,
  input,
  row,
  slider,
  stack,
  text,
  type UiBox,
  type UiInput,
  type UiNode,
  type UiPaint,
  type UiSlider,
  type UiTextStyle,
  withAlpha,
} from "./ui-node";
import { textWidth } from "./ui-type";

interface UiSizeRowOptions {
  label: string;
  words: { fewer: string; more: string; max: string } | null;
  value: number;
  most: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  touch?: boolean;
  onSize: (size: number) => void;
}

type KeyboardKind = "text" | "email" | "numeric" | "decimal";

interface UiTypingFieldOptions extends UiTypingOptions {
  hint?: string;
  error?: string;
  alertsError?: boolean;
  labelUnseen?: boolean;
}

interface UiTypingOptions extends Pick<
  UiInput,
  "value" | "onType" | "onCaret" | "onKey" | "holds" | "align" | "grow" | "width"
> {
  label: string;
  iconUrl?: string;
  placeholder?: string;
  keyboard?: KeyboardKind;
  autofill?: "email" | "nickname" | "one-time-code" | "off";
  mostLetters?: number;
  disabled?: boolean;
  attributes?: Readonly<Record<string, string>>;
  focusWhen?: string;
}

const DISABLED_STRENGTH = 0.5;
const FIELD_GAP = 8;
const BESIDE_POINT = 16;
const AMOUNT_LEAST_DIGITS = 3;
const THUMB = { mouse: 18, touch: 28 } as const;
const SIZE_STEP_WIDTH = 32;
const CODE_BOX = { width: 48, height: 64 } as const;

const inputAttributes = ({
  keyboard = "text",
  autofill,
  mostLetters,
  disabled,
  attributes,
}: UiTypingOptions): Record<string, string> => ({
  inputmode: keyboard,
  ...(autofill && { autocomplete: autofill }),
  ...(mostLetters !== undefined && { maxlength: String(mostLetters) }),
  ...(disabled && { disabled: "" }),
  ...attributes,
});

export const fieldsOf = (look: UiLook) => {
  const { type, tone } = look;
  const refusedEdge = { border: tone.bad, borderWidth: 2 } as const;

  const typingWell = (options: UiTypingOptions & { refused?: boolean }): UiBox => {
    const { label, iconUrl, placeholder, disabled, refused = false, grow } = options;
    const { iconSize } = look.field;
    const pad = options.align === "center" ? look.field.pad : Math.max(look.field.pad, BESIDE_POINT);
    const strength = disabled ? DISABLED_STRENGTH : 1;
    const { rest, hover, chosen, off } = look.surface.field;
    const shown = (paint: UiPaint): UiPaint => (refused ? { ...paint, ...refusedEdge } : paint);
    const wellInput = input({
      value: options.value,
      onType: options.onType,
      onCaret: options.onCaret,
      onKey: options.onKey,
      holds: options.holds,
      align: options.align,
      width: options.width,
      height: look.control,
      pad: [0, pad, 0, iconUrl ? pad + iconSize + FIELD_GAP : pad],
      style: look.field.type,
      color: withAlpha(tone.ink, strength),
      placeholder: placeholder ? { text: placeholder, color: withAlpha(tone.muted, strength) } : undefined,
      paint: disabled ? off : shown(rest),
      hover: disabled ? undefined : shown(hover),
      focus: shown(chosen),
      element: {
        tag: "input",
        label,
        focusWhen: options.focusWhen,
        attributes: { ...inputAttributes(options), ...(refused && { "aria-invalid": "true" }) },
      },
    });
    const mark: UiNode | undefined = iconUrl
      ? image(iconUrl, iconSize, { offset: [pad, 0], opacity: strength })
      : undefined;
    return stack([wellInput, mark], { grow, align: "center" });
  };

  const typingField = ({
    hint,
    error,
    alertsError = false,
    labelUnseen = false,
    ...options
  }: UiTypingFieldOptions): UiBox => {
    const line = error ?? hint;
    return column(
      [
        !labelUnseen && text(options.label, type.label, tone.muted, { silent: true }),
        typingWell({
          ...options,
          refused: error !== undefined,
          attributes: { ...options.attributes, ...(line && { "aria-description": line }) },
        }),
        line &&
          text(line, type.label, error === undefined ? tone.muted : tone.bad, {
            element: error !== undefined && alertsError ? { tag: "p", attributes: { role: "alert" } } : undefined,
          }),
      ],
      { gap: 6, grow: options.grow, fieldWithLine: error !== undefined },
    );
  };

  const codeBoxes = ({
    length,
    refused,
    most = Infinity,
    ...options
  }: Omit<UiTypingOptions, "keyboard" | "autofill" | "mostLetters"> & {
    length: number;
    refused: boolean;
    most?: number;
  }): UiBox => {
    const { value: code, disabled } = options;
    const strength = disabled ? DISABLED_STRENGTH : 1;
    const gaps = (length - 1) * FIELD_GAP;
    const width = Math.min(most, length * CODE_BOX.width + gaps);
    const digit: UiTextStyle = { ...type.strong, size: type.title.size, line: type.title.line };
    const { rest: well, chosen, off } = look.surface.well;
    const rest = { ...well, border: tone.muted, borderWidth: 2 };
    const paintOf = (index: number): UiPaint => {
      if (disabled) return off;
      if (refused) return { ...rest, ...refusedEdge };
      return index === code.length ? chosen : rest;
    };
    const box = (_: unknown, index: number): UiBox =>
      row([code[index] && text(code[index], digit, withAlpha(tone.ink, strength), { silent: true })], {
        width: (width - gaps) / length,
        height: CODE_BOX.height,
        align: "center",
        justify: "center",
        paint: paintOf(index),
      });
    return stack(
      [
        row(Array.from({ length }, box), { gap: FIELD_GAP }),
        input({
          value: code,
          onType: options.onType,
          onKey: options.onKey,
          width,
          height: CODE_BOX.height,
          style: digit,
          color: tone.ink,
          unseen: true,
          element: {
            tag: "input",
            label: options.label,
            attributes: {
              ...inputAttributes({ ...options, keyboard: "numeric", autofill: "one-time-code", mostLetters: length }),
              ...(refused && { "aria-invalid": "true" }),
            },
          },
        }),
      ],
      { justify: "center" },
    );
  };

  const amountField = ({ label, value, most, disabled, onSize }: UiSizeRowOptions): UiBox => {
    const digits = Math.max(AMOUNT_LEAST_DIGITS, formatTypedNumber(most).length);
    return typingWell({
      label,
      disabled,
      align: "center",
      value: formatTypedNumber(value),
      keyboard: "numeric",
      width: Math.ceil(textWidth("0", look.field.type) * digits) + look.field.pad * 2 + 2,
      onType: (typed) => onSize(readTypedAmount(typed, { min: 0, max: most, decimals: false }) ?? 0),
      holds: (typed) => typed.trim() === "" && value === 0,
    });
  };

  const [goldTop, goldFoot] = look.bar.fill.gold;
  const volumeThumb = { thumb: 14, thumbTall: 20, thumbFace: { fill: goldTop, fillTo: goldFoot, radius: 4 } };

  const slide = ({ label, value, most, step = 1, disabled = false, touch, onSize }: UiSizeRowOptions): UiSlider =>
    slider({
      value,
      min: 0,
      max: most,
      step,
      disabled,
      fill: tone.gold,
      rest: look.bar.track,
      thumbFace: disabled ? look.disc.add.off : look.disc.add.rest,
      thumb: THUMB[touch ? "touch" : "mouse"],
      height: touch ? look.control : undefined,
      grow: 1,
      onSlide: onSize,
      element: { tag: "input", label },
    });

  const sizeButton = (
    words: string,
    label: string | undefined,
    press: (() => void) | undefined,
    { width, chosen }: { width?: number; chosen?: boolean } = {},
  ): UiBox => {
    const face = look.surface.secondary;
    const letters = label === undefined ? type.strong : type.value;
    return row([text(words, letters, withAlpha(tone.ink, press ? 1 : DISABLED_STRENGTH))], {
      width,
      height: look.control,
      leastPress: FINGER_PRESS,
      pad: width === undefined ? [0, 14, 0, 14] : undefined,
      align: "center",
      justify: "center",
      paint: press ? (chosen ? face.chosen : face.rest) : face.off,
      hover: press && face.hover,
      element: {
        tag: "button",
        label,
        press,
        voice: "click",
        attributes: {
          ...(!press && { disabled: "" }),
          ...(chosen !== undefined && { "aria-pressed": String(chosen) }),
        },
      },
    });
  };

  const sizeRow = (options: UiSizeRowOptions): UiBox => {
    const { words, value, most, max = most, step = 1, disabled = false } = options;
    const onSize = (size: number) => options.onSize(Math.max(0, Math.min(size - (size % step), most)));
    const set = { ...options, onSize };
    const by = (change: number, reached: boolean) => (disabled || reached ? undefined : () => onSize(value + change));
    const width = SIZE_STEP_WIDTH;
    if (!words) return row([{ ...slide(set), ...volumeThumb }], { align: "center", grow: 1 });
    return row(
      [
        sizeButton("−", words.fewer, by(-step, value <= 0), { width }),
        slide(set),
        sizeButton("+", words.more, by(step, value >= most), { width }),
        amountField(set),
        sizeButton(words.max, undefined, disabled ? undefined : () => onSize(max), {
          chosen: value === max && max > 0,
        }),
      ],
      {
        gap: 6,
        align: "center",
        element: { tag: "div", attributes: { "data-size-row": "" } },
      },
    );
  };

  return { typingField, codeBoxes, sizeRow };
};
