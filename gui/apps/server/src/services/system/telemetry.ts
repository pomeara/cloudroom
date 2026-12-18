import { AsyncLocalStorage } from "node:async_hooks";
import type { CustomProviderModel } from "@cloudroom/config/app-managed-config";
import { getInstalledPlugin, type DbConnection } from "@cloudroom/db";
import { isPublicModel } from "@cloudroom/domain";
import type { DownloadableLocalEngineId } from "@cloudroom/process-utils/local-models";
import type { PiSetupEvent } from "@cloudroom/server-contract";
import type { RequestAppSurface } from "@cloudroom/config/app-surface";
import { isPublicPlugin } from "../plugins/plugin-registration.js";
import type { ProviderRegistryService } from "../providers/provider-registry.js";
import { modelName } from "./usage-analytics.js";

/** The desktop app's first-run setup funnel: which step people see, act on, finish, skip, or leave. */
export const SETUP_STEPS = ["account", "agent", "github", "project", "first_agent"] as const;
export const SETUP_ACTIONS = ["viewed", "started", "done", "skipped", "closed", "detected", "waitlist"] as const;
export const SETUP_AGENTS = ["pi", "opencode", "cursor", "hermes", "grok", "devin", "droid", "kimi", "antigravity", "fx", "openclaw", "agent-zero"] as const;
export const SETUP_DETAILS = ["github", "gitlab", "google", "email", "claude", "codex", "both", "none", "existing", "found", "folder", "recent_folder", "bb_import", "chat_import", "auto", "manual", "repos", "mac", "cloud", "local", "blocked", "cancelled", "failed", ...SETUP_AGENTS] as const;

export type TelemetryValue = string | number | boolean | null;

/** Where a thread runs: on this computer, in its own cloud sandbox, or on the older shared cloud VM. */
export type TelemetryExecution = "local" | "cloud_sandbox" | "cloud_vm";

export type TelemetryEvent =
  | { name: "app_started"; properties?: { update_needs_password: boolean } }
  | { name: "setup_snapshot" | "agent_connect" | "cli_install" | "account_sign_in_failed" | "update_install" | "update_ready" | "app_crash" | "windows_install"; properties: Record<string, TelemetryValue> }
  | {
      name: "thread_created";
      properties: {
        execution: TelemetryExecution;
        is_child_thread: boolean;
        provider: string;
        /** An imported chat's first message: its agent starts now, not at import. */
        imported?: true;
      };
    }
  | {
      name: "harness_switched";
      properties: {
        execution: TelemetryExecution;
        from: string;
        to: string;
        resend: boolean;
        outcome: "ok" | "failed";
        in_session?: boolean;
        step?: string | null;
        code?: string | null;
        ms?: number;
        error_message?: string | null;
      };
    }
  | {
      name: "teleport";
      properties: {
        direction: "to_local" | "to_cloud";
        provider: string;
        outcome: "ok" | "failed" | "cancelled";
        step?: string | null;
        code?: string | null;
        ms?: number;
        conflicts?: number;
        error_message?: string | null;
      };
    }
  | {
      name: "user_message_sent";
      properties: {
        execution: TelemetryExecution;
        is_child_thread: boolean;
        message_source: "queued_message" | "thread_create" | "thread_send";
        provider: string;
        model?: string | null;
        reasoning_level?: string | null;
        service_tier?: string | null;
        permission_mode?: string | null;
        started_by?: "person" | "script" | "agent" | "system";
        /** A message the user typed in the first agent's thread (services/system/first-agent.ts). */
        first_agent?: true;
      };
    }
  | {
      name: "first_response";
      properties: {
        /** The first agent's reply. */
        first_agent?: true;
        execution: TelemetryExecution;
        is_child_thread: boolean;
        message_source: "queued_message" | "thread_create" | "thread_send";
        ms: number;
        provider: string;
        sandbox_woke: boolean | null;
        startup_source?: string | null;
        sandbox_start_ms?: number | null;
        model?: string | null;
        reasoning_level?: string | null;
        service_tier?: string | null;
        harness_version?: string | null;
        /** Local threads: the environment provider, like `git-worktree` for Local Worktree. */
        environment_provider?: string | null;
        /** How long the provider took to create the workspace, on the message whose send created it. */
        workspace_create_ms?: number | null;
        seconds_since_first_launch?: number;
      };
    }
  | {
      name: "provider_auth_failed";
      properties: {
        execution: TelemetryExecution;
        provider: string;
        provider_code: string | null;
        running_threads: number;
      };
    }
  | {
      name: "setup_step";
      properties: {
        step: (typeof SETUP_STEPS)[number];
        action: (typeof SETUP_ACTIONS)[number];
        detail: (typeof SETUP_DETAILS)[number] | null;
        agents?: string;
        seconds_since_first_launch?: number;
        copy_logins?: boolean | null;
        mac_access?: string | null;
      };
    }
  | { name: "pi_setup"; properties: PiSetupEvent }
  | { name: "settings_search_no_results"; properties: { query: string } }
  | { name: "bug_report_clicked" }
  | { name: "share"; properties: { action: ShareAction; share_id: string | null; provider?: string; execution?: TelemetryExecution } }
  | {
      name: "plugin_installed";
      properties: {
        plugin_id: string | null;
        provenance: "builtin" | "catalog" | "direct";
        marketplace: string | null;
        source_kind: "builtin" | "git" | "npm" | "path";
      };
    }
  | { name: "plugin_usage"; properties: { plugin_id: string; tool: number; cli: number; mention: number; ui: number } }
  | { name: "plugins_snapshot"; properties: { enabled: string; disabled: string } }
  | {
      name: "token_usage";
      properties: { day: string; provider: string; model: string; is_child_thread: boolean; input: number; cached: number; cache_write: number; output: number; turns: number };
    }
  | { name: "skill_usage"; properties: { day: string; skill_runs: number; threads: number } }
  | { name: "agent_hours"; properties: { day: string; local_s: number; cloud_s: number } }
  | {
      name: "turn_silent";
      properties: {
        reason: "no_reply" | "empty"; ms: number; execution: TelemetryExecution; is_child_thread: boolean;
        message_source: "queued_message" | "thread_create" | "thread_send"; provider: string; model: string | null;
        thread_status: string; turn_started: boolean;
        started_by?: string; first_agent?: true;
      };
    }
  | {
      name: "turn_failed";
      properties: {
        execution: TelemetryExecution; is_child_thread: boolean; provider: string; error_category: string; error_message: string | null; first_agent?: true;
        http_status?: number; provider_code?: string;
        failure_stage?: "before_accept" | "before_output" | "after_output";
        hermes_stage?: "before_accept" | "before_output" | "after_output";
        ms?: number; attempt?: number; model?: string | null; local_engine?: DownloadableLocalEngineId | null;
        started_by?: string;
        cloud_code?: string | null; cloud_step?: string | null; local_logins?: string; default_agent?: string;
        disconnect_kind?: string;
        daemon_gone_s?: number;
        socket_close_code?: number;
        daemon_exit_code?: number | null;
        daemon_exit_signal?: string | null;
        daemon_exit_reason?: string | null;
        daemon_uptime_s?: number;
        free_mem_mb?: number;
        total_mem_mb?: number;
      };
    }
  | {
      name: "plan_limit_resolved";
      properties: { provider: string; execution: TelemetryExecution; is_child_thread: boolean; how: "account_switch" | "agent_switch" | "retry" | "user"; blocked_ms: number };
    }
  | { name: "limit_card"; properties: { provider: string; execution: TelemetryExecution; can_switch_account: boolean; other_agents: number } }
  | { name: "upgrade_prompt"; properties: { where: (typeof UPGRADE_PROMPTS)[number]; action: "viewed" | "clicked"; detail?: UpgradePromptDetail } }
  | { name: "activation_step"; properties: { step: ActivationStep; action: "clicked" | "done" | "hidden" } }
  | { name: "ghost_chats"; properties: { ask: "import" | "connect"; action: (typeof GHOST_ACTIONS)[number]; agent?: string } }
  | { name: "popup"; properties: { popup: Popup; action: "viewed" | "closed" | PopupDetail } }
  | { name: "corner"; properties: { card: CornerCard; key: string; action: "viewed" | CornerAnswer; variant?: string } }
  | { name: "wrapped"; properties: { month: string; action: (typeof WRAPPED_ACTIONS)[number] } }
  | { name: "prompt_suggestion"; properties: { action: "shown" | "accepted"; provider: string } }
  | { name: "skill_suggestion"; properties: { action: "shown" | "accepted" | "dismissed" } }
  | { name: "cloud_choice"; properties: { action: (typeof CLOUD_CHOICE_ACTIONS)[number]; reason: (typeof CLOUD_CHOICE_REASONS)[number] | null } }
  | { name: "feature_usage"; properties: { execution: FeatureUsageExecution } & Partial<Record<FeatureUsageKey, number>> }
  | { name: "ui_health"; properties: UiHealthSample }
  | { name: "desktop_cpu"; properties: { avg_pct: number; peak_pct: number; high_s: number; sampled_s: number } }
  | { name: "queue_delivery"; properties: { outcome: "failed" | "dropped"; message: string; waiting_on: string | null; thread_status: string | null; error: string | null; detail: string | null } };

export const SHARE_CLICKS = ["opened", "copied"] as const;
export type ShareAction = (typeof SHARE_CLICKS)[number] | "created" | "updated" | "stopped" | "continued";
export const WRAPPED_ACTIONS = ["viewed", "opened", "closed", "saved", "copied", "shared"] as const;
export const CLOUD_CHOICE_ACTIONS = ["picked_local", "cloud_blocked", "forced_local", "switched_agent"] as const;
export const CLOUD_CHOICE_REASONS = ["signed_out", "agent_unsupported", "agent_not_in_cloud", "claude_not_connected", "queue", "region"] as const;
export const UPGRADE_PROMPTS = ["limit_notice", "queue", "queue_badge", "capacity_card", "capacity_badge", "limit_link", "plan_card", "free_tip", "auto_delete", "try_cloud", "new_thread_cloud", "limit_notice_pack", "mac_battery", "mac_cpu", "mac_memory", "mac_heat", "mac_disk", "mac_network", "moment_slept", "moment_quit", "moment_crowded", "one_click_scan", "account_menu", "account_menu_buy", "settings_account", "analytics_credits", "renewal_banner", "uncensored_gate"] as const;
export const UPGRADE_PROMPT_DETAILS = ["ineligible", "confirm", "signed_out", "credits", "plan", "confirmed", "dismissed"] as const;
export type UpgradePromptDetail = (typeof UPGRADE_PROMPT_DETAILS)[number];
export const ACTIVATION_STEPS = ["cloud", "skill", "loop", "subagents", "phone"] as const;
export type ActivationStep = (typeof ACTIVATION_STEPS)[number];
export const GHOST_ACTIONS = ["viewed", "clicked", "closed", "done", "held_out"] as const;
export const POPUPS = ["credits", "star", "install", "star_card", "cloud_card"] as const;
export type Popup = (typeof POPUPS)[number];
export const POPUP_DETAILS = ["starred", "opened", "already", "migrated"] as const;
export type PopupDetail = (typeof POPUP_DETAILS)[number];
export const CORNER_CARDS = ["invite", "call", "checklist", "wrapped", "loop", "scan", "partner", "build"] as const;
export type CornerCard = (typeof CORNER_CARDS)[number];
export const CORNER_ANSWERS = ["opened", "closed"] as const;
export type CornerAnswer = (typeof CORNER_ANSWERS)[number];
export const FEATURE_USAGE_KEYS = [
  "slash_skill", "slash_fast", "slash_reasoning", "slash_model", "slash_location",
  "mention_file", "mention_thread", "mention_plugin", "snippet", "voice", "attachment",
  "cmd_k", "panel_diff", "panel_files", "panel_terminal", "panel_preview",
  "thread_fork", "thread_rewind", "thread_stop", "permission_switch",
] as const;
export type FeatureUsageKey = (typeof FEATURE_USAGE_KEYS)[number];
export const FEATURE_USAGE_EXECUTIONS = ["local", "cloud_sandbox", "cloud_vm", "app"] as const;
export type FeatureUsageExecution = (typeof FEATURE_USAGE_EXECUTIONS)[number];
export type UiHealthKey =
  | "minutes" | "freezes" | "freezes_1s" | "freeze_ms" | "jank_ms" | "page_loads" | "thread_opens" | "thread_open_ms"
  | "max_freeze_ms" | "heap_mb" | "dom_nodes" | "thread_open_max_ms";
export type UiHealthSample = Partial<Record<UiHealthKey, number>>;

export type PluginTelemetryProperties = Record<string, TelemetryValue>;

/** Masks custom/non-public model names and private/custom provider IDs before events leave this computer. */
export interface TelemetryPrivacyFilter {
  isPrivateModel(model: string): boolean;
  isPrivateProvider(provider: string): boolean;
}

/** Used when building user-initiated bug reports, so private providers and models never leave in them. */
export function createTelemetryPrivacyFilter(args: {
  db: DbConnection;
  getCustomModels: () => readonly CustomProviderModel[];
  providerRegistry: Pick<ProviderRegistryService, "get" | "list">;
}): TelemetryPrivacyFilter {
  return {
    isPrivateModel(model: string): boolean {
      const customModels = args.getCustomModels();
      if (customModels.length > 0) {
        const normalized = modelName(model);
        const configured = customModels.some(
          (entry) =>
            entry.model === model ||
            entry.displayName === model ||
            (normalized !== "Unknown" && modelName(entry.model) === normalized),
        );
        if (configured) return true;
      }
      return !isPublicModel(model);
    },
    isPrivateProvider(provider: string): boolean {
      if (!provider || provider === "none") return false;
      const registration = args.providerRegistry.get(provider);
      if (registration !== null) {
        if (registration.bridgeOptions.customAgent === true) return true;
        const plugin = getInstalledPlugin(args.db, registration.pluginId);
        return (
          plugin !== undefined &&
          !isPublicPlugin(plugin.provenance, plugin.catalogMarketplaceName ?? undefined)
        );
      }
      // Once ACP providers are loaded, every shipped ACP agent is registered; any other `acp-*` ID is a removed custom one.
      if (
        provider.startsWith("acp-") &&
        args.providerRegistry.list().some((entry) => entry.info.family === "acp")
      ) {
        return true;
      }
      return false;
    },
  };
}

export interface TelemetryService {
  capture(event: TelemetryEvent): void;
  capturePlugin(pluginId: string, name: string, properties: PluginTelemetryProperties): void;
  recordFeatureUsage(execution: FeatureUsageExecution, counts: Partial<Record<FeatureUsageKey, number>>): void;
  recordUiHealth(sample: UiHealthSample): void;
  recordDesktopCpu(percent: number, elapsedMs: number): void;
  flushHourly(): void;
  flush(): Promise<void>;
  isEnabled(): boolean;
  pendingCount(): number;
  setEnabled(enabled: boolean): void;
}

const noopTelemetryService: TelemetryService = {
  capture: () => {},
  capturePlugin: () => {},
  recordFeatureUsage: () => {},
  recordUiHealth: () => {},
  recordDesktopCpu: () => {},
  flushHourly: () => {},
  flush: () => Promise.resolve(),
  isEnabled: () => false,
  pendingCount: () => 0,
  setEnabled: () => {},
};

export function createNoopTelemetryService(): TelemetryService {
  return noopTelemetryService;
}

/** The surface of the request being handled (`desktop`, `web`, `mobile`, `api`); undefined outside a request. */
const telemetryAppSurfaceStorage = new AsyncLocalStorage<RequestAppSurface>();

export function currentAppSurface(): RequestAppSurface | undefined {
  return telemetryAppSurfaceStorage.getStore();
}

export function runWithTelemetryAppSurface<T>(
  appSurface: RequestAppSurface,
  callback: () => T,
): T {
  return telemetryAppSurfaceStorage.run(appSurface, callback);
}
