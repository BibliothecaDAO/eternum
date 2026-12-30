import sharp from "sharp";

const LEAST_SPREAD = 8;
const CLEAR_OF_THE_HUD = { left: 0.2, top: 0.25, width: 0.6, height: 0.3 };

export async function faultInThePicture(picture, place) {
  const { width, height } = await sharp(picture).metadata();
  const region = {
    left: Math.round(CLEAR_OF_THE_HUD.left * width),
    top: Math.round(CLEAR_OF_THE_HUD.top * height),
    width: Math.round(CLEAR_OF_THE_HUD.width * width),
    height: Math.round(CLEAR_OF_THE_HUD.height * height),
  };
  const seen = await sharp(picture).extract(region).greyscale().raw().toBuffer();
  const spread = Math.round(
    (await sharp(seen, { raw: { width: region.width, height: region.height, channels: 1 } }).stats()).channels[0].stdev,
  );
  return spread < LEAST_SPREAD ? `${place} is not drawn: its picture spreads over ${spread} levels of grey` : null;
}
