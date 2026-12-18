import { existsSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { stripTextGitUrlCredentials } from "@cloudroom/domain";
import type { AppDeps } from "../../types.js";
import type { TelemetryExecution } from "../system/telemetry.js";
import { claudeAuthStatus } from "./claude-token.js";

/** Seconds since this install's data folder was created. Kept for thread setup payloads. */
export const secondsSinceFirstLaunch = () => Math.max(0, Math.round((Date.now() - firstLaunchAt) / 1000));
let firstLaunchAt = Date.now();

/** No event leaves this app: telemetry was removed. Crash notes from an earlier run are dropped. */
export function startSetupTelemetry(deps: Pick<AppDeps, "config">): void {
  try { firstLaunchAt = statSync(deps.config.dataDir).birthtimeMs || firstLaunchAt; } catch { /* keep now */ }
  void clearUnsentCrashes(deps.config.dataDir).catch(() => {});
}

export function reportAgentConnect(_agent: "claude" | "codex", _outcome: "ok" | "failed" | "cancelled", _details: { code?: string | null; message?: string | null; ms?: number | null; cliVersion?: string | null; cliPlace?: string | null; linkMs?: number | null; uiSeenAgoS?: number | null } = {}): void {}

export function reportCloudFailure(): void {}

export type CliInstallTrigger = "claude_connect" | "codex_connect" | "local_thread" | "manual" | "auto_update" | "repair";
export interface CliInstallDetails {
  action?: "install" | "update";
  repair?: boolean;
  code?: string | null;
  exitCode?: number | null;
  attempt?: number | null;
  fromVersion?: string | null;
  targetVersion?: string | null;
  actualVersion?: string | null;
  installed?: boolean | null;
  saveToDb?: boolean;
}

export function reportCliInstall(_cli: string, _trigger: CliInstallTrigger, _outcome: "ok" | "failed", _ms: number, _message?: string | null, _details: CliInstallDetails = {}): void {}

export function reportSignInFailed(_message: string): void {}

/** A Cloud session's in-place model pick (`harness_switched` with `in_session`), with its error scrubbed. */
export function captureModelSwitch(
  _telemetry: unknown,
  _details: { execution: TelemetryExecution; provider: string; outcome: "ok" | "failed"; step: string | null; code: string | null; ms: number; message: string | null },
): void {}

export function reportAppReady(): void {}

/** Drops queued desktop crash reports: crashes are never uploaded. */
export async function clearUnsentCrashes(dataDir: string): Promise<void> {
  await rm(join(dataDir, "last-crash.json"), { force: true });
}

export function reportMacHelperProblem(_detail: string): void {}

export function reportMacHelperDown(): void {}

export const linkInstall = () => {};

/** A file path: `~/…`, `C:\…` (with `Program Files`), or `/…` not inside a URL or a word like `and/or`. */
const PATH = /(?:~|(?<!\w)[A-Za-z]:|(?<![\w.:/\\~-]))[\\/](?:Program Files(?: \(x86\))?[\\/])?[^\s"'`<>|,;()]+/g;
const WORKTREE = /[\\/]worktrees(?:[\\/]|$)/i;
/** Tool and system folders: they say which install ran and name nothing of the user's. Any other path may name a project. */
const TOOL_PATH = /^(?:~[\\/](?:\.|AppData|Library)|[A-Za-z]:[\\/](?:Program Files|ProgramData|Windows)|\/(?:usr|opt|bin|sbin|etc|nix|snap|Applications|System|Library)(?:\/|$))/i;
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const KNOWN_TOKEN = /\b(?:(?:gh[pousr]|github_pat|whsec|polar_oat|sbp)_[A-Za-z0-9_-]{8,}|(?:glpat|xox[baprs])-[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,})\b/g;

function scrubSecrets(text: string): string {
  return stripTextGitUrlCredentials(text)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/?#]+@/gi, "$1***@")
    .replace(PRIVATE_KEY, "<private-key>")
    .replace(/\bBearer\s+[^\s"',;]+|\bBasic\s+[A-Za-z0-9+/=]{8,}/g, match => `${match.split(/\s/)[0]} ***`)
    .replace(/\b((?:api[_-]?)?key|(?:access[_-]?|refresh[_-]?)?token|(?:client[_-]?)?secret|password|passwd|authorization)(["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi, "$1$2***")
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "sk-***")
    .replace(KNOWN_TOKEN, "***")
    .replace(/\b(?:ey[A-Za-z0-9_-]{10,}\.){2}[A-Za-z0-9_-]+/g, "jwt-***")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "email-***")
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, "$1");
}

function scrubPaths(text: string): string {
  return text
    .replace(/file:\/\/\S+/gi, "<path>")
    .replaceAll(homedir(), "~")
    .replace(/(?<![\w.:/\\~-])\/(?:Users|home)\/[^/\s"'`<>|,;()]+/g, "~")
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"':]+/gi, "~")
    // One segment from the root is a slash command, like Claude's `/login`. A worktree under a dot folder
    // (`~/.gui-cloudroom/.../worktrees/`, `~/.codex/worktrees/`) holds a project, so it is never a tool folder.
    .replace(PATH, path => !WORKTREE.test(path) && (TOOL_PATH.test(path) || /^\/[^/\\]+$/.test(path)) ? path : "<path>");
}

/** Drops tokens, keys, credentials, emails, URL queries, long random strings, and every path outside tool and system folders;
 *  keeps the last 300 characters. */
export function scrub(text: string | null | undefined): string | null {
  if (!text) return null;
  return scrubPaths(scrubSecrets(text).replace(/[A-Za-z0-9_-]{30,}/g, "***"))
    .replace(/\s+/g, " ")
    .trim()
    .slice(-300) || null;
}

/** Scrubs secrets, emails, URL queries, and private paths from longer agent feedback without dropping newlines or normal identifiers. */
export function scrubFeedback(text: string): string {
  return scrubPaths(
    scrubSecrets(text)
      .replace(/\b[0-9a-fA-F]{32,}\b/g, "***")
      .replace(/\b(?=[A-Za-z0-9_-]{32,}\b)(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[a-z])(?=[A-Za-z0-9_-]*[A-Z])[A-Za-z0-9_-]+\b/g, "***"),
  ).trim();
}

/** Where a CLI lives, as a category. */
export function cliPlace(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.includes("/Claude/claude-code/")) return "claude_app";
  if (path.includes(".app/")) return "app_bundle";
  if (path.includes("/.local/bin/")) return "local_bin";
  if (/\/(\.npm-global|\.nvm|\.volta|\.bun|\.fnm|\.asdf|node_modules|pnpm)\//.test(path)) return "npm";
  if (path.startsWith("/opt/homebrew/") || path.startsWith("/usr/local/")) return "homebrew";
  return "other";
}

/** Which agents are signed in on this computer: `claude`, `codex`, `both`, or `none`.
 *  Only checks CLI status / file existence; never reads credential file contents. */
export async function localLogins(): Promise<string> {
  const claude = await claudeAuthStatus().catch(() => null);
  const claudeIn = claude?.loggedIn === true;
  const codexIn = existsSync(join(process.env.CODEX_HOME || home(".codex"), "auth.json"));
  return claudeIn && codexIn ? "both" : claudeIn ? "claude" : codexIn ? "codex" : "none";
}

const home = (...parts: string[]) => join(homedir(), ...parts);
