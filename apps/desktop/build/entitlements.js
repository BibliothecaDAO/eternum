const { readFile, writeFile } = require("node:fs/promises");

exports.beforePack = async ({ electronPlatformName, packager }) => {
  if (electronPlatformName !== "darwin") return;
  const template = await readFile("build/entitlements.mac.plist", "utf8");
  const team = process.env.APPLE_TEAM_ID;
  if (team && !/^[A-Z0-9]{10}$/.test(team)) throw new Error("Invalid Apple team ID");
  const identifier = team
    ? `<key>com.apple.application-identifier</key><string>${team}.${packager.appInfo.id}</string>`
    : "";
  await writeFile("dist/entitlements.mac.plist", template.replace("</dict>", identifier + "</dict>"));
};
