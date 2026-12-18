import {
  createRoomDesktopVersionFeedFileName,
  type RoomDesktopVersionFeedPlatform,
} from "@cloudroom/desktop-contract";

type DesktopReleaseChannel = "latest" | "nightly";

// ROOM_DESKTOP_UPDATE_BASE_URL is set only at build time, for update tests against a local feed.
export const CLOUDROOM_UPDATE_BASE_URL =
  process.env.ROOM_DESKTOP_UPDATE_BASE_URL ||
  "https://github.com/davidondrej/cloudroom/releases/latest/download/";

interface DesktopReleaseInfo {
  /** The macOS bundle id (desktop-release-channel.mjs). Squirrel.Mac names its folders after it. */
  appId: "dev.cloudroom.gui" | "dev.cloudroom.gui.nightly";
  applicationName: "Cloudroom" | "Cloudroom Nightly";
  channel: DesktopReleaseChannel;
  iconFileName: "icon.png" | "icon-nightly.png";
  releaseTag: "desktop-latest" | "desktop-nightly";
  updateReleaseBaseUrl: string;
}

export function createDesktopReleaseInfo(
  channel: DesktopReleaseChannel,
): DesktopReleaseInfo {
  const nightly = channel === "nightly";
  const releaseTag = nightly ? "desktop-nightly" : "desktop-latest";

  return {
    appId: nightly ? "dev.cloudroom.gui.nightly" : "dev.cloudroom.gui",
    applicationName: nightly ? "Cloudroom Nightly" : "Cloudroom",
    channel,
    iconFileName: nightly ? "icon-nightly.png" : "icon.png",
    releaseTag,
    updateReleaseBaseUrl: CLOUDROOM_UPDATE_BASE_URL,
  };
}

function resolveBuiltDesktopReleaseChannel(
  rawChannel: string | undefined,
): DesktopReleaseChannel {
  if (rawChannel === undefined || rawChannel.length === 0) {
    return "latest";
  }
  if (rawChannel === "latest" || rawChannel === "nightly") {
    return rawChannel;
  }

  throw new Error(
    `Built desktop release channel must be latest or nightly, got ${String(rawChannel)}.`,
  );
}

export const DESKTOP_RELEASE_CHANNEL = resolveBuiltDesktopReleaseChannel(
  process.env.ROOM_DESKTOP_RELEASE_CHANNEL,
);
export const DESKTOP_RELEASE_INFO = createDesktopReleaseInfo(
  DESKTOP_RELEASE_CHANNEL,
);
const DESKTOP_UPDATE_RELEASE_BASE_URL =
  DESKTOP_RELEASE_INFO.updateReleaseBaseUrl;

export function createDesktopUpdateFeedUrl(
  platform: RoomDesktopVersionFeedPlatform,
): string {
  return `${DESKTOP_UPDATE_RELEASE_BASE_URL}${createRoomDesktopVersionFeedFileName(platform)}`;
}

export interface DesktopAutoUpdateFeedConfig {
  channel: DesktopReleaseChannel;
  provider: "generic";
  url: string;
}

export const DESKTOP_AUTO_UPDATE_FEED_CONFIG: DesktopAutoUpdateFeedConfig = {
  channel: DESKTOP_RELEASE_CHANNEL,
  provider: "generic",
  url: DESKTOP_UPDATE_RELEASE_BASE_URL,
};

interface DesktopUpdateSupport {
  autoUpdate: boolean;
  versionCheck: boolean;
}

interface ResolveDesktopUpdateSupportArgs {
  canReplaceAppImage: (appImagePath: string) => boolean;
  env: NodeJS.ProcessEnv;
  platform: RoomDesktopVersionFeedPlatform;
}

const UPDATE_OFF_VALUES = new Set(["0", "false", "no", "n", "off"]);

/** ROOM_UPDATE_CHECK / CLOUDROOM_UPDATE_CHECK = 0/false/off (or DO_NOT_TRACK set): the desktop
 *  never phones the release feed — the guarantee that a fully offline install makes zero requests. */
function updateCheckDisabled(env: NodeJS.ProcessEnv): boolean {
  if (env.DO_NOT_TRACK?.trim()) return true;
  for (const raw of [env.ROOM_UPDATE_CHECK ?? env.CLOUDROOM_UPDATE_CHECK]) {
    const val = raw?.trim().toLowerCase();
    if (val && UPDATE_OFF_VALUES.has(val)) return true;
  }
  return false;
}

export function resolveDesktopUpdateSupport(
  args: ResolveDesktopUpdateSupportArgs,
): DesktopUpdateSupport {
  if (updateCheckDisabled(args.env)) {
    return { autoUpdate: false, versionCheck: false };
  }

  // The NSIS installer replaces the per-user install in place, as Squirrel.Mac does on macOS.
  if (args.platform === "macos" || args.platform === "windows") {
    return { autoUpdate: true, versionCheck: true };
  }

  const appImagePath = args.env.APPIMAGE?.trim() ?? "";
  if (appImagePath.length === 0) {
    return { autoUpdate: false, versionCheck: true };
  }

  return {
    autoUpdate: args.canReplaceAppImage(appImagePath),
    versionCheck: true,
  };
}
