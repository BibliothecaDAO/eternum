import sharp from "sharp";

export async function brightnessLeftBehind(openShot, closedShot, windowRect, page) {
  const [behind, bare] = await Promise.all([openShot, closedShot].map((shot) => greyAround(shot, windowRect, page)));
  return behind === null || !bare ? null : Math.round((behind / bare) * 100) / 100;
}

async function greyAround(shot, windowRect, page) {
  const { data, info } = await sharp(shot).greyscale().raw().toBuffer({ resolveWithObject: true });
  const across = info.width / page.width;
  const down = info.height / page.height;
  const isUnderWindow = (x, y) =>
    x >= windowRect.left * across &&
    x < windowRect.right * across &&
    y >= windowRect.top * down &&
    y < windowRect.bottom * down;
  let sum = 0;
  let count = 0;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (isUnderWindow(x, y)) continue;
      sum += data[(y * info.width + x) * info.channels];
      count += 1;
    }
  }
  return count === 0 ? null : sum / count;
}
