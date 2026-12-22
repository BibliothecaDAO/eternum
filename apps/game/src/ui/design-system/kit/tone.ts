export type Tone = "calm" | "amber" | "ember";

export const TONE_TEXT: Record<Tone, string> = {
  calm: "text-kit-cream",
  amber: "text-kit-hot",
  ember: "text-kit-ember",
};

export const TONE_FILL: Record<Tone, string> = {
  calm: "bg-kit-gold",
  amber: "bg-kit-hot",
  ember: "bg-kit-ember",
};

export const TONE_STROKE: Record<Tone, string> = {
  calm: "stroke-kit-amber",
  amber: "stroke-kit-hot",
  ember: "stroke-kit-ember",
};
