const fs = require("node:fs");
const path = require("node:path");
const { notarize } = require("@electron/notarize");

function isTruthy(value) {
  return ["1", "true", "yes"].includes(String(value || "").toLowerCase());
}

exports.default = async function notarizeApp(context) {
  if (context.electronPlatformName !== "darwin") {
    return;
  }

  if (isTruthy(process.env.SKIP_NOTARIZE)) {
    console.log("[notarize] Skipping because SKIP_NOTARIZE is set.");
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  if (!fs.existsSync(appPath)) {
    throw new Error(`[notarize] App not found at: ${appPath}`);
  }

  const appBundleId = context.packager.appInfo.id;
  const keychainProfile = process.env.APPLE_KEYCHAIN_PROFILE;
  const defaultKeychain = path.join(process.env.HOME || "", "Library/Keychains/login.keychain-db");
  const configuredKeychain = process.env.APPLE_KEYCHAIN || defaultKeychain;
  const keychain = configuredKeychain && fs.existsSync(configuredKeychain) ? configuredKeychain : undefined;
  const appleId = process.env.APPLE_ID;
  const appleIdPassword = process.env.APPLE_APP_SPECIFIC_PASSWORD;
  const teamId = process.env.APPLE_TEAM_ID;

  let options;
  if (keychainProfile) {
    options = {
      tool: "notarytool",
      appPath,
      appBundleId,
      keychainProfile,
      keychain
    };
  } else if (appleId && appleIdPassword && teamId) {
    options = {
      tool: "notarytool",
      appPath,
      appBundleId,
      appleId,
      appleIdPassword,
      teamId
    };
  } else {
    console.log(
      "[notarize] Skipping. Set APPLE_KEYCHAIN_PROFILE or APPLE_ID + APPLE_APP_SPECIFIC_PASSWORD + APPLE_TEAM_ID."
    );
    return;
  }

  console.log(`[notarize] Submitting ${appPath}`);
  await notarize(options);
  console.log("[notarize] Notarization complete.");
};
