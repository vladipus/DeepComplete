import { DeepCompleteSettings, TriggerMode } from "./config";

export type SettingsMenuAction =
  | "setApiKey"
  | "testApiKey"
  | "clearApiKey"
  | "pauseRequests"
  | "resumeRequests"
  | "toggleWorkspace"
  | "toggleLanguage"
  | "toggleEnabled"
  | "chooseTriggerMode"
  | "chooseModel"
  | "allowSensitiveFile"
  | "revokeSensitiveFileOverride"
  | "viewUsage"
  | "openSettings";

export interface SettingsMenuItem {
  action: SettingsMenuAction;
  label: string;
  description?: string;
  detail?: string;
}

export interface TriggerModeOption {
  mode: TriggerMode;
  label: string;
  description: string;
  detail: string;
}

export interface ModelOption {
  model: string;
  label: string;
  description: string;
  detail: string;
}

export interface SettingsMenuState {
  hasApiKey: boolean;
  settings: Pick<
    DeepCompleteSettings,
    "enabled" | "triggerMode" | "model" | "disableInWorkspace" | "disabledLanguages"
  >;
  usageBrief: string;
  isPaused: boolean;
  pauseUntil?: number;
  languageId?: string;
  sensitiveFileState?: "blocked" | "overridden";
}

export function buildSettingsMenuItems(state: SettingsMenuState): SettingsMenuItem[] {
  const { hasApiKey, settings } = state;
  const items: SettingsMenuItem[] = [];

  if (state.sensitiveFileState === "blocked") {
    items.push({
      action: "allowSensitiveFile",
      label: "$(unlock) Allow SENSITIVE File for This Session",
      description: "Temporarily bypass sensitive-file protections for this open file",
      detail: "Asks for confirmation. Ends when the file is closed or VS Code restarts.",
    });
  } else if (state.sensitiveFileState === "overridden") {
    items.push({
      action: "revokeSensitiveFileOverride",
      label: "$(lock) Restore SENSITIVE File Protection",
      description: "Revoke the temporary override for this open file now",
    });
  }

  items.push(
    {
      action: "setApiKey",
      label: hasApiKey ? "$(key) Replace API Key" : "$(key) Set API Key",
      description: "Stored in VS Code SecretStorage",
    },
  );

  if (hasApiKey) {
    items.push({
      action: "testApiKey",
      label: "$(beaker) Test API Key",
      description: "Send one small synthetic request to verify the key and endpoint",
    });
    items.push({
      action: "clearApiKey",
      label: "$(trash) Clear API Key",
      description: "Remove the key from VS Code SecretStorage",
    });
  }

  items.push(
    state.isPaused
      ? {
          action: "resumeRequests",
          label: "$(debug-continue) Resume Requests",
          description: formatPauseDescription(state.pauseUntil),
        }
      : {
          action: "pauseRequests",
          label: "$(debug-pause) Pause for 15 Minutes",
          description: "Temporarily pause requests in this window",
        },
    {
      action: "toggleWorkspace",
      label: `$(folder) Workspace: ${settings.disableInWorkspace ? "Disabled" : "Enabled"}`,
      description: `Click to ${settings.disableInWorkspace ? "allow" : "disable"} DeepComplete in this workspace`,
    },
  );

  if (state.languageId) {
    const language = state.languageId.toLowerCase();
    const languageDisabled = settings.disabledLanguages.includes(language);
    items.push({
      action: "toggleLanguage",
      label: languageDisabled
        ? `$(code) Enable Completions for ${language}`
        : `$(code) Disable Completions for ${language}`,
      description: languageDisabled ? "Currently excluded by disabledLanguages" : "Add to disabledLanguages",
    });
  }

  items.push(
    {
      action: "toggleEnabled",
      label: settings.enabled ? "$(check) DeepComplete: Enabled" : "$(close) DeepComplete: Disabled",
      description: `Click to ${settings.enabled ? "disable" : "enable"}`,
    },
    {
      action: "chooseTriggerMode",
      label: `$(settings-gear) Trigger Mode: ${settings.triggerMode === "automatic" ? "Automatic" : "Manual"}`,
      description: "Click to change",
      detail:
        settings.triggerMode === "automatic"
          ? "Source context is sent automatically after typing pauses."
          : "Requests are sent only when you trigger a completion.",
    },
    {
      action: "chooseModel",
      label: `$(chip) Model: ${settings.model}`,
      description: "Click to change",
    },
    {
      action: "viewUsage",
      label: "$(graph) Usage & Cost",
      description: state.usageBrief,
      detail: "Local statistics only. Costs are estimates from DeepSeek list prices.",
    },
    {
      action: "openSettings",
      label: "$(gear) Open Extension Settings",
      description: "Endpoint, context limits, exclusions, and disabled languages",
    },
  );

  return items;
}

function formatPauseDescription(pauseUntil: number | undefined): string {
  if (pauseUntil === undefined) {
    return "Paused in this window";
  }

  return `Paused until ${new Date(pauseUntil).toISOString().slice(11, 19)} UTC`;
}

export function buildTriggerModeOptions(): TriggerModeOption[] {
  return [
    {
      mode: "manual",
      label: "$(shield) Manual",
      description: "Recommended",
      detail: "Send context only when you explicitly trigger an inline completion.",
    },
    {
      mode: "automatic",
      label: "$(zap) Automatic",
      description: "Sends context after typing pauses",
      detail: "Enable only for code you are comfortable sending to the configured endpoint.",
    },
  ];
}

export function buildModelOptions(): ModelOption[] {
  return [
    {
      model: "deepseek-flash",
      label: "$(zap) DeepSeek Flash",
      description: "deepseek-flash · lower cost",
      detail: "Default model. Fast, economical suggestions for everyday coding.",
    },
    {
      model: "deepseek-v4-pro",
      label: "$(star) DeepSeek V4 Pro",
      description: "deepseek-v4-pro · higher cost",
      detail: "Use when Flash suggestions are not sufficient. Input and output tokens cost more.",
    },
  ];
}
