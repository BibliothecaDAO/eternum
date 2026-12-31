import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

await sharp("../game/public/images/logos/realms-contour.webp")
  .resize(1024, 1024, { fit: "contain", background: "#00000000" })
  .toFile("dist/icon.png");

if (process.platform === "darwin") {
  const template = await readFile("build/entitlements.mac.plist", "utf8");
  const team = process.env.APPLE_TEAM_ID;
  if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error("Invalid Apple team ID");
  const identifier = team
    ? `<key>com.apple.application-identifier</key><string>${team}.party.realms.desktop</string>`
    : "";
  await writeFile("dist/entitlements.mac.plist", template.replace("</dict>", identifier + "</dict>"));
}
