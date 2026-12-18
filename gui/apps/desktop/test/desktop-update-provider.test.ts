import { describe, expect, it } from "vitest";
import {
  createDesktopUpdateFeedUrl,
  resolveDesktopUpdateSupport,
} from "../src/desktop-update-provider.js";

describe("desktop update feed url", () => {
  it("gives each platform its own feed file inside one release tag", () => {
    expect(createDesktopUpdateFeedUrl("macos")).toBe(
      "https://github.com/davidondrej/cloudroom/releases/latest/download/desktop-version.json",
    );
    expect(createDesktopUpdateFeedUrl("linux")).toBe(
      "https://github.com/davidondrej/cloudroom/releases/latest/download/desktop-version-linux.json",
    );
    expect(createDesktopUpdateFeedUrl("windows")).toBe(
      "https://github.com/davidondrej/cloudroom/releases/latest/download/desktop-version-windows.json",
    );
  });
});

const APP_IMAGE_PATH = "/home/user/Apps/bb-0.37.0-x86_64.AppImage";
const alwaysReplaceable = () => true;
const neverReplaceable = () => false;

describe("desktop update support", () => {
  it("enables both update paths on macOS", () => {
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: neverReplaceable,
        env: {},
        platform: "macos",
      }),
    ).toEqual({ autoUpdate: true, versionCheck: true });
  });

  it("installs updates on Windows like macOS", () => {
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: neverReplaceable,
        env: {},
        platform: "windows",
      }),
    ).toEqual({ autoUpdate: true, versionCheck: true });
  });

  it("installs updates on Linux only inside an AppImage", () => {
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: alwaysReplaceable,
        env: { APPIMAGE: APP_IMAGE_PATH },
        platform: "linux",
      }),
    ).toEqual({ autoUpdate: true, versionCheck: true });
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: alwaysReplaceable,
        env: {},
        platform: "linux",
      }),
    ).toEqual({ autoUpdate: false, versionCheck: true });
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: alwaysReplaceable,
        env: { APPIMAGE: "  " },
        platform: "linux",
      }),
    ).toEqual({ autoUpdate: false, versionCheck: true });
  });

  it("refuses to install into an AppImage it cannot replace", () => {
    const checked: Array<string> = [];

    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: (path) => {
          checked.push(path);
          return false;
        },
        env: { APPIMAGE: APP_IMAGE_PATH },
        platform: "linux",
      }),
    ).toEqual({ autoUpdate: false, versionCheck: true });
    expect(checked).toEqual([APP_IMAGE_PATH]);
  });

  it("does not consult the filesystem on macOS", () => {
    let consulted = false;

    resolveDesktopUpdateSupport({
      canReplaceAppImage: () => {
        consulted = true;
        return true;
      },
      env: { APPIMAGE: APP_IMAGE_PATH },
      platform: "macos",
    });

    expect(consulted).toBe(false);
  });
});

describe("desktop update check opt-out", () => {
  const disabled = { autoUpdate: false, versionCheck: false };

  it("ROOM_UPDATE_CHECK=0 disables the version check everywhere", () => {
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: alwaysReplaceable,
        env: { ROOM_UPDATE_CHECK: "0" },
        platform: "macos",
      }),
    ).toEqual(disabled);
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: alwaysReplaceable,
        env: { ROOM_UPDATE_CHECK: "0", APPIMAGE: APP_IMAGE_PATH },
        platform: "linux",
      }),
    ).toEqual(disabled);
  });

  it("CLOUDROOM_UPDATE_CHECK accepts the usual off spellings", () => {
    for (const value of ["false", "no", "n", "off", " 0 "]) {
      expect(
        resolveDesktopUpdateSupport({
          canReplaceAppImage: neverReplaceable,
          env: { CLOUDROOM_UPDATE_CHECK: value },
          platform: "windows",
        }),
      ).toEqual(disabled);
    }
  });

  it("DO_NOT_TRACK also silences the release feed", () => {
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: alwaysReplaceable,
        env: { DO_NOT_TRACK: "1" },
        platform: "macos",
      }),
    ).toEqual(disabled);
  });

  it("on values keep the check on", () => {
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: neverReplaceable,
        env: { ROOM_UPDATE_CHECK: "1" },
        platform: "macos",
      }),
    ).toEqual({ autoUpdate: true, versionCheck: true });
    expect(
      resolveDesktopUpdateSupport({
        canReplaceAppImage: neverReplaceable,
        env: { ROOM_UPDATE_CHECK: "" },
        platform: "macos",
      }),
    ).toEqual({ autoUpdate: true, versionCheck: true });
  });
});
