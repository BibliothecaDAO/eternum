import sharp from "sharp";

await sharp("../game/public/images/logos/realms-contour.webp")
  .resize(1024, 1024, { fit: "contain", background: "#00000000" })
  .toFile("dist/icon.png");
